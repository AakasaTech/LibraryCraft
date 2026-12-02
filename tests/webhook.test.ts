// Keys for the route test must be in place before lib/env.ts is first loaded.
import { beforeAll, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";

vi.hoisted(() => {
  process.env.STRIPE_SECRET_KEY = "sk_test_unit";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_unit";
  process.env.STRIPE_PRICE_PRO_MONTHLY = "price_test_pro_month";
  process.env.STRIPE_PRICE_FAMILY_YEARLY = "price_test_family_year";
});

import { prisma } from "@/lib/db/client";
import { handleStripeEvent } from "@/lib/billing/webhook";
import { createWorkspaceWithOwner } from "./setup/factories";
import { checkoutCompleted, event, FAMILY_PRICE, paymentFailed, subscription, subscriptionEvent } from "./fixtures/stripe";

const T = 1_800_000_000; // event times: seconds
const noRetrieve = { retrieveSubscription: vi.fn(async () => { throw new Error("unexpected Stripe call"); }) };

async function newWorkspace() {
  return (await createWorkspaceWithOwner()).workspace;
}
const planOf = async (id: string) => (await prisma.workspace.findUniqueOrThrow({ where: { id } })).planId;
const subOf = (workspaceId: string) => prisma.subscription.findUnique({ where: { workspaceId } });

describe("stripe webhook handler", () => {
  it("customer.subscription.created upgrades the workspace and records the subscription", async () => {
    const ws = await newWorkspace();
    const sub = subscription({ workspaceId: ws.id, periodEnd: 1_900_000_000, cancelAtPeriodEnd: true });
    expect(await handleStripeEvent(subscriptionEvent("created", sub, T), noRetrieve)).toBe("processed");

    expect(await planOf(ws.id)).toBe("pro");
    expect(await subOf(ws.id)).toMatchObject({
      stripeSubscriptionId: sub.id,
      stripePriceId: "price_test_pro_month",
      status: "ACTIVE",
      cancelAtPeriodEnd: true,
      currentPeriodEnd: new Date(1_900_000_000 * 1000), // read from the subscription item
    });
  });

  it("checkout.session.completed syncs the subscription fetched from Stripe", async () => {
    const ws = await newWorkspace();
    const sub = subscription({ workspaceId: ws.id, priceId: FAMILY_PRICE });
    const retrieve = { retrieveSubscription: vi.fn(async () => sub) };
    expect(await handleStripeEvent(checkoutCompleted(sub.id, T), retrieve)).toBe("processed");
    expect(retrieve.retrieveSubscription).toHaveBeenCalledWith(sub.id);
    expect(await planOf(ws.id)).toBe("family");
  });

  it("checkout then subscription.created (either order) leaves one consistent row", async () => {
    const ws = await newWorkspace();
    const sub = subscription({ workspaceId: ws.id });
    const retrieve = { retrieveSubscription: vi.fn(async () => sub) };
    await handleStripeEvent(subscriptionEvent("created", sub, T + 1), noRetrieve);
    await handleStripeEvent(checkoutCompleted(sub.id, T), retrieve); // older: ignored
    expect(await prisma.subscription.count({ where: { workspaceId: ws.id } })).toBe(1);
    expect(await planOf(ws.id)).toBe("pro");
  });

  it("ignores a duplicate delivery of the same event", async () => {
    const ws = await newWorkspace();
    const created = subscriptionEvent("created", subscription({ workspaceId: ws.id }), T);
    expect(await handleStripeEvent(created, noRetrieve)).toBe("processed");
    await prisma.workspace.update({ where: { id: ws.id }, data: { planId: "free" } }); // would be re-upgraded if replayed
    expect(await handleStripeEvent(created, noRetrieve)).toBe("duplicate");
    expect(await planOf(ws.id)).toBe("free");
    expect(await prisma.stripeEvent.count({ where: { id: created.id } })).toBe(1);
  });

  it("ignores an older event that arrives after a newer one", async () => {
    const ws = await newWorkspace();
    const customerId = `cus_${ws.id}`;
    const sub = subscription({ workspaceId: ws.id, customerId });
    await handleStripeEvent(subscriptionEvent("created", sub, T), noRetrieve);
    await handleStripeEvent(subscriptionEvent("deleted", { ...sub, status: "canceled" }, T + 100), noRetrieve);
    expect(await planOf(ws.id)).toBe("free");

    // The "updated: active" from before the cancellation shows up late.
    expect(await handleStripeEvent(subscriptionEvent("updated", sub, T + 50), noRetrieve)).toBe("stale");
    expect(await planOf(ws.id)).toBe("free");
    expect((await subOf(ws.id))!.status).toBe("CANCELED");
  });

  it("cancellation downgrades to Free but keeps the library's books and members", async () => {
    const { workspace } = await createWorkspaceWithOwner();
    const edition = await prisma.edition.create({ data: { title: "Keep me", authors: [], source: "MANUAL" } });
    await prisma.copy.create({ data: { workspaceId: workspace.id, editionId: edition.id } });
    const sub = subscription({ workspaceId: workspace.id });
    await handleStripeEvent(subscriptionEvent("created", sub, T), noRetrieve);
    await handleStripeEvent(subscriptionEvent("deleted", { ...sub, status: "canceled" }, T + 1), noRetrieve);

    expect(await planOf(workspace.id)).toBe("free");
    expect(await prisma.copy.count({ where: { workspaceId: workspace.id } })).toBe(1);
    expect(await prisma.workspaceMember.count({ where: { workspaceId: workspace.id } })).toBe(1);
  });

  it("invoice.payment_failed marks the subscription past due but keeps the paid plan", async () => {
    const ws = await newWorkspace();
    const sub = subscription({ workspaceId: ws.id });
    await handleStripeEvent(subscriptionEvent("created", sub, T), noRetrieve);
    const retrieve = { retrieveSubscription: vi.fn(async () => ({ ...sub, status: "past_due" }) as Stripe.Subscription) };
    expect(await handleStripeEvent(paymentFailed(sub.id, T + 10), retrieve)).toBe("processed");
    expect((await subOf(ws.id))!.status).toBe("PAST_DUE");
    expect(await planOf(ws.id)).toBe("pro");
  });

  it("does not downgrade a paying workspace when the price isn't mapped to a plan", async () => {
    const ws = await newWorkspace();
    await handleStripeEvent(subscriptionEvent("created", subscription({ workspaceId: ws.id }), T), noRetrieve);
    const sub = subscription({ workspaceId: ws.id, priceId: "price_unknown" });
    await handleStripeEvent(subscriptionEvent("updated", sub, T + 1), noRetrieve);
    expect(await planOf(ws.id)).toBe("pro");
    expect((await subOf(ws.id))!.stripePriceId).toBe("price_unknown");
  });

  it("an incomplete first payment doesn't change the plan", async () => {
    const ws = await newWorkspace();
    await handleStripeEvent(subscriptionEvent("created", subscription({ workspaceId: ws.id, status: "incomplete" }), T), noRetrieve);
    expect(await planOf(ws.id)).toBe("free");
    expect((await subOf(ws.id))!.status).toBe("INCOMPLETE");
  });

  it("a late 'deleted' for an old subscription can't end the newer one", async () => {
    const ws = await newWorkspace();
    const oldSub = subscription({ workspaceId: ws.id, subId: `sub_old_${ws.id}` });
    const newSub = subscription({ workspaceId: ws.id, subId: `sub_new_${ws.id}` });
    await handleStripeEvent(subscriptionEvent("created", oldSub, T), noRetrieve);
    await handleStripeEvent(subscriptionEvent("created", newSub, T + 10), noRetrieve);
    // Stripe reports the old one ending, stamped after the new one started.
    expect(await handleStripeEvent(subscriptionEvent("deleted", { ...oldSub, status: "canceled" }, T + 20), noRetrieve)).toBe("stale");
    expect(await planOf(ws.id)).toBe("pro");
    expect((await subOf(ws.id))!.stripeSubscriptionId).toBe(newSub.id);
  });

  it("returns 'ignored' (so Stripe stops retrying) for unknown workspaces and unrelated events", async () => {
    expect(await handleStripeEvent(subscriptionEvent("created", subscription({ workspaceId: "no-such-workspace" }), T), noRetrieve)).toBe("ignored");
    expect(await handleStripeEvent(subscriptionEvent("created", subscription(), T), noRetrieve)).toBe("ignored");
    expect(await handleStripeEvent(event("customer.created", {}, T), noRetrieve)).toBe("ignored");
  });

  it("a failure mid-processing saves nothing, so Stripe's retry is handled normally", async () => {
    const ws = await newWorkspace();
    const bad = subscription({ workspaceId: ws.id, periodEnd: Number.NaN }); // invalid date: the upsert throws
    const evt = subscriptionEvent("created", bad, T);
    await expect(handleStripeEvent(evt, noRetrieve)).rejects.toThrow();
    expect(await prisma.stripeEvent.count({ where: { id: evt.id } })).toBe(0);
    expect(await subOf(ws.id)).toBeNull();

    const fixed = subscriptionEvent("created", subscription({ workspaceId: ws.id }), T, evt.id);
    expect(await handleStripeEvent(fixed, noRetrieve)).toBe("processed");
    expect(await planOf(ws.id)).toBe("pro");
  });
});

describe("stripe webhook route", () => {
  let POST: (req: Request) => Promise<Response>;
  beforeAll(async () => {
    ({ POST } = await import("@/app/api/webhooks/stripe/route"));
  });
  const post = (body: string, signature?: string) =>
    POST(new Request("http://localhost/api/webhooks/stripe", { method: "POST", body, headers: signature ? { "stripe-signature": signature } : {} }));
  const sign = (body: string) => new Stripe("sk_test_unit").webhooks.generateTestHeaderString({ payload: body, secret: "whsec_unit" });

  it("rejects missing and invalid signatures", async () => {
    const body = JSON.stringify(subscriptionEvent("created", subscription(), T));
    expect((await post(body)).status).toBe(400);
    expect((await post(body, "t=1,v1=bad")).status).toBe(400);
    const tampered = sign(body);
    expect((await post(body + " ", tampered)).status).toBe(400); // body changed after signing
  });

  it("accepts a correctly signed event and applies it", async () => {
    const ws = await newWorkspace();
    const body = JSON.stringify(subscriptionEvent("created", subscription({ workspaceId: ws.id }), T));
    const res = await post(body, sign(body));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true, result: "processed" });
    expect(await planOf(ws.id)).toBe("pro");
  });
});
