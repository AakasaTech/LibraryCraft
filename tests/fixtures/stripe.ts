import { randomUUID } from "node:crypto";
import type Stripe from "stripe";

// Minimal Stripe objects: only the fields the webhook handler reads, cast to Stripe's types.
export const PRO_PRICE = "price_test_pro_month";
export const FAMILY_PRICE = "price_test_family_year";

type SubOpts = {
  workspaceId?: string; // omit to simulate a subscription we can't tie to a workspace
  status?: string;
  priceId?: string;
  customerId?: string;
  subId?: string;
  periodEnd?: number;
  cancelAtPeriodEnd?: boolean;
};

export function subscription(o: SubOpts = {}): Stripe.Subscription {
  return {
    id: o.subId ?? `sub_${randomUUID()}`,
    object: "subscription",
    status: o.status ?? "active",
    customer: o.customerId ?? `cus_${randomUUID()}`,
    cancel_at_period_end: o.cancelAtPeriodEnd ?? false,
    metadata: o.workspaceId ? { workspaceId: o.workspaceId } : {},
    items: { data: [{ price: { id: o.priceId ?? PRO_PRICE }, current_period_end: o.periodEnd ?? 1_900_000_000 }] },
  } as unknown as Stripe.Subscription;
}

export function event<T>(type: string, object: T, created: number, id = `evt_${randomUUID()}`): Stripe.Event {
  return { id, type, created, object: "event", data: { object } } as unknown as Stripe.Event;
}

export const subscriptionEvent = (type: "created" | "updated" | "deleted", sub: Stripe.Subscription, created: number, id?: string) =>
  event(`customer.subscription.${type}`, sub, created, id);

export const checkoutCompleted = (subscriptionId: string, created: number) =>
  event("checkout.session.completed", { object: "checkout.session", mode: "subscription", subscription: subscriptionId }, created);

export const paymentFailed = (subscriptionId: string, created: number) =>
  event("invoice.payment_failed", { object: "invoice", parent: { type: "subscription_details", subscription_details: { subscription: subscriptionId } } }, created);
