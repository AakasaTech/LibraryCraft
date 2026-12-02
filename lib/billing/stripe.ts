import "server-only";
import Stripe from "stripe";
import { env } from "@/lib/env";

export class BillingNotConfiguredError extends Error {
  constructor() {
    super("Billing isn't set up yet. Please try again later.");
    this.name = "BillingNotConfiguredError";
  }
}

let client: Stripe | null = null;

/** The Stripe client, created on first use. Uses the API version this stripe-node release is built for. */
export function getStripe(): Stripe {
  if (!env.STRIPE_SECRET_KEY) throw new BillingNotConfiguredError();
  return (client ??= new Stripe(env.STRIPE_SECRET_KEY));
}
