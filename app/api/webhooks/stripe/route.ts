import { getStripe } from "@/lib/billing/stripe";
import { handleStripeEvent } from "@/lib/billing/webhook";
import { env } from "@/lib/env";
import { logger } from "@/lib/log";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature || !env.STRIPE_WEBHOOK_SECRET || !env.STRIPE_SECRET_KEY) {
    return Response.json({ error: "Not configured or unsigned" }, { status: 400 });
  }
  const stripe = getStripe();
  let event;
  try {
    // The signature covers the exact bytes, so verify the raw text before anything parses it.
    event = stripe.webhooks.constructEvent(await request.text(), signature, env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }
  try {
    const result = await handleStripeEvent(event, { retrieveSubscription: (id) => stripe.subscriptions.retrieve(id) });
    return Response.json({ received: true, result });
  } catch (err) {
    logger.error("stripe webhook failed", err, { eventId: event.id, type: event.type });
    return Response.json({ error: "Webhook handler failed" }, { status: 500 }); // Stripe retries
  }
}
