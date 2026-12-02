import "server-only";
import type Stripe from "stripe";
import { prisma } from "@/lib/db/client";
import type { SubscriptionStatus } from "@/prisma/generated/client";
import { logger } from "@/lib/log";
import { planEffect, planForPrice } from "./plans";

// Stripe is the source of truth for subscription state, and this is the only code that writes Subscription.
// It runs without a user session, so (like the reminders cron) it uses the raw client with an explicit
// workspaceId rather than getTenantDb.

export type WebhookDeps = { retrieveSubscription: (id: string) => Promise<Stripe.Subscription> };
export type WebhookResult = "processed" | "duplicate" | "stale" | "ignored";

const STATUS: Record<string, SubscriptionStatus> = {
  active: "ACTIVE",
  trialing: "TRIALING",
  past_due: "PAST_DUE",
  canceled: "CANCELED",
  incomplete: "INCOMPLETE",
  incomplete_expired: "CANCELED",
  unpaid: "UNPAID",
  paused: "UNPAID",
};
const ENDED = new Set<SubscriptionStatus>(["CANCELED", "UNPAID"]);

const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : (v?.id ?? null));

/** The subscription an event is about; for checkout and invoice events, fetched from Stripe so we sync its real state. */
async function subscriptionFor(event: Stripe.Event, deps: WebhookDeps): Promise<Stripe.Subscription | null> {
  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return event.data.object;
    case "checkout.session.completed": {
      const id = event.data.object.mode === "subscription" ? idOf(event.data.object.subscription) : null;
      return id ? deps.retrieveSubscription(id) : null;
    }
    case "invoice.payment_failed": {
      const id = idOf(event.data.object.parent?.subscription_details?.subscription);
      return id ? deps.retrieveSubscription(id) : null;
    }
    default:
      return null;
  }
}

/**
 * Applies a verified Stripe event. Safe to call twice with the same event (duplicate), and with events out of order
 * (older than what's stored: stale). Throws on failure with nothing saved, so Stripe's retry reprocesses it.
 */
export async function handleStripeEvent(event: Stripe.Event, deps: WebhookDeps): Promise<WebhookResult> {
  const sub = await subscriptionFor(event, deps); // network call, before the transaction
  if (!sub) return "ignored";
  const eventAt = new Date(event.created * 1000);
  const status = STATUS[sub.status] ?? "INCOMPLETE";
  const customerId = idOf(sub.customer)!;
  const item = sub.items.data[0];
  const priceId = item?.price.id ?? null;

  return prisma.$transaction(async (tx) => {
    // createMany+skipDuplicates rather than create: a unique error would abort the Postgres transaction.
    const { count } = await tx.stripeEvent.createMany({ data: [{ id: event.id, type: event.type }], skipDuplicates: true });
    if (count === 0) return "duplicate";

    const known = await tx.subscription.findUnique({ where: { stripeCustomerId: customerId }, select: { workspaceId: true } });
    const workspaceId = sub.metadata?.workspaceId || known?.workspaceId;
    const workspace = workspaceId ? await tx.workspace.findUnique({ where: { id: workspaceId }, select: { id: true } }) : null;
    if (!workspace) {
      logger.error("stripe: no workspace for subscription", undefined, { subscriptionId: sub.id, eventId: event.id });
      return "ignored";
    }

    const existing = await tx.subscription.findUnique({ where: { workspaceId: workspace.id } });
    if (existing?.stripeEventAt && eventAt < existing.stripeEventAt) return "stale";
    // A leftover event for an old subscription must not end the workspace's newer one.
    if (existing?.stripeSubscriptionId && existing.stripeSubscriptionId !== sub.id && ENDED.has(status) && !ENDED.has(existing.status)) {
      return "stale";
    }

    const data = {
      stripeCustomerId: customerId,
      stripeSubscriptionId: sub.id,
      stripePriceId: priceId,
      status,
      currentPeriodEnd: item ? new Date(item.current_period_end * 1000) : null, // per item since the Basil API version
      cancelAtPeriodEnd: sub.cancel_at_period_end,
      stripeEventAt: eventAt,
    };
    await tx.subscription.upsert({ where: { workspaceId: workspace.id }, create: { workspaceId: workspace.id, ...data }, update: data });

    const effect = planEffect(sub.status);
    let planId: string | undefined;
    if (effect === "free") planId = "free";
    else if (effect === "keep-paid") {
      planId = (priceId && planForPrice(priceId)) || undefined;
      // An unknown price is a config mistake: log it, but never downgrade a paying customer over it.
      if (!planId) logger.error("stripe: price not mapped to a plan", undefined, { priceId, subscriptionId: sub.id });
    }
    if (planId) await tx.workspace.update({ where: { id: workspace.id }, data: { planId } });
    return "processed";
  });
}
