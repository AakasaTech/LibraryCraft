"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/auth/guards";
import { PAID_PLAN_IDS, priceFor } from "@/lib/billing/plans";
import { BillingNotConfiguredError, getStripe } from "@/lib/billing/stripe";
import { env } from "@/lib/env";
import { logger } from "@/lib/log";

const checkoutSchema = z.object({
  workspace: z.string().min(1),
  plan: z.enum(PAID_PLAN_IDS),
  interval: z.enum(["month", "year"]),
});

const back = (slug: string, query: string) => `/${slug}/billing?${query}`;

// redirect() works by throwing, so Stripe calls sit in a try block and the redirect happens after it.
async function toStripe(slug: string, create: () => Promise<string | null>): Promise<never> {
  let url: string | null = null;
  let error = "failed";
  try {
    url = await create();
  } catch (err) {
    if (err instanceof BillingNotConfiguredError) error = "not-configured";
    else logger.error("stripe call failed", err);
  }
  redirect(url ?? back(slug, `error=${error}`));
}

/** OWNER only: starts a Stripe Checkout subscription. Stripe (via the webhook) decides when the plan changes. */
export async function checkoutAction(formData: FormData) {
  const input = checkoutSchema.safeParse(Object.fromEntries(formData));
  const slug = String(formData.get("workspace") ?? "");
  if (!input.success) redirect(back(slug, "error=failed"));
  const { user, workspace, db } = await requireMember(input.data.workspace, "OWNER");
  // Paid workspaces change plan in the portal, so nobody ends up with two subscriptions.
  if (workspace.planId !== "free") redirect(back(workspace.slug, "error=already-paid"));
  const price = priceFor(input.data.plan, input.data.interval);
  if (!price) redirect(back(workspace.slug, "error=not-configured"));
  const existing = await db.subscription.findUnique({ where: { workspaceId: workspace.id }, select: { stripeCustomerId: true } });

  return toStripe(workspace.slug, async () => {
    const session = await getStripe().checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      client_reference_id: workspace.id,
      metadata: { workspaceId: workspace.id },
      subscription_data: { metadata: { workspaceId: workspace.id } },
      ...(existing ? { customer: existing.stripeCustomerId } : { customer_email: user.email }),
      success_url: `${env.NEXT_PUBLIC_APP_URL}${back(workspace.slug, "checkout=success")}`,
      cancel_url: `${env.NEXT_PUBLIC_APP_URL}${back(workspace.slug, "checkout=cancelled")}`,
    });
    return session.url;
  });
}

/** OWNER only: opens the Stripe Customer Portal (change plan, payment method, cancel, invoices). */
export async function portalAction(formData: FormData) {
  const slug = String(formData.get("workspace") ?? "");
  const { workspace, db } = await requireMember(slug, "OWNER");
  const sub = await db.subscription.findUnique({ where: { workspaceId: workspace.id }, select: { stripeCustomerId: true } });
  if (!sub) redirect(back(workspace.slug, "error=no-subscription"));
  return toStripe(workspace.slug, async () => {
    const session = await getStripe().billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: `${env.NEXT_PUBLIC_APP_URL}${back(workspace.slug, "")}`,
    });
    return session.url;
  });
}
