// Plan definitions (docs/SPEC.md). prisma/seed.ts writes these to the Plan table, and a test keeps them in step.
// Pure module (no server-only, no env import) so the seed and tests can use it. null = unlimited.

export const FEATURES = ["bulkScan", "csv", "borrowerReminders", "coverScan", "orgTools"] as const;
export type Feature = (typeof FEATURES)[number];

export type PlanId = "free" | "pro" | "family" | "organisation";

type PlanDef = {
  id: PlanId;
  name: string;
  maxCopies: number | null;
  maxMembers: number | null;
  monthlyCoverScans: number;
  features: Feature[];
};

const paid: Feature[] = ["bulkScan", "csv", "borrowerReminders", "coverScan"];

export const PLANS: PlanDef[] = [
  { id: "free", name: "Free", maxCopies: 300, maxMembers: 2, monthlyCoverScans: 10, features: ["coverScan"] },
  { id: "pro", name: "Pro", maxCopies: null, maxMembers: 2, monthlyCoverScans: 100, features: paid },
  { id: "family", name: "Family", maxCopies: null, maxMembers: 6, monthlyCoverScans: 100, features: paid },
  { id: "organisation", name: "Organisation", maxCopies: null, maxMembers: null, monthlyCoverScans: 100, features: [...paid, "orgTools"] },
];

export const PAID_PLAN_IDS = ["pro", "family", "organisation"] as const;
export type PaidPlanId = (typeof PAID_PLAN_IDS)[number];
export type Interval = "month" | "year";

export const hasFeature = (plan: { features: string[] }, feature: Feature) => plan.features.includes(feature);

// Stripe price ids come from env, keyed by plan and interval.
const PRICE_ENV: Record<PaidPlanId, Record<Interval, string>> = {
  pro: { month: "STRIPE_PRICE_PRO_MONTHLY", year: "STRIPE_PRICE_PRO_YEARLY" },
  family: { month: "STRIPE_PRICE_FAMILY_MONTHLY", year: "STRIPE_PRICE_FAMILY_YEARLY" },
  organisation: { month: "STRIPE_PRICE_ORG_MONTHLY", year: "STRIPE_PRICE_ORG_YEARLY" },
};

type Env = Record<string, string | undefined>;

export function priceFor(plan: PaidPlanId, interval: Interval, env: Env = process.env): string | null {
  return env[PRICE_ENV[plan][interval]] || null;
}

export function planForPrice(priceId: string, env: Env = process.env): PaidPlanId | null {
  for (const plan of PAID_PLAN_IDS) {
    for (const interval of ["month", "year"] as const) if (priceFor(plan, interval, env) === priceId) return plan;
  }
  return null;
}

/** What a Stripe subscription status means for the workspace's plan. */
export type PlanEffect = "keep-paid" | "free" | "unchanged";

export function planEffect(stripeStatus: string): PlanEffect {
  switch (stripeStatus) {
    case "active":
    case "trialing":
    case "past_due": // grace period while Stripe retries the payment
      return "keep-paid";
    case "canceled":
    case "unpaid":
    case "incomplete_expired":
    case "paused":
      return "free";
    default: // incomplete: the first payment hasn't completed yet
      return "unchanged";
  }
}
