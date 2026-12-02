import Link from "next/link";
import { requireMember } from "@/lib/auth/guards";
import { planUsage } from "@/lib/billing/limits";
import { PAID_PLAN_IDS, PLANS, priceFor } from "@/lib/billing/plans";
import { formatDay } from "@/lib/lending/overdue";
import { checkoutAction, portalAction } from "./actions";

const ERRORS: Record<string, string> = {
  failed: "We couldn't reach Stripe. Please try again.",
  "not-configured": "Billing isn't set up yet. Please try again later.",
  "already-paid": "This library already has a paid plan. Use Manage billing to change it.",
  "no-subscription": "There's no subscription to manage yet.",
};

export default async function BillingPage({ params, searchParams }: PageProps<"/[workspace]/billing">) {
  const { workspace: slug } = await params;
  const { checkout, error } = await searchParams;
  const { workspace, member } = await requireMember(slug, "ADMIN");
  const { plan, subscription, usage } = await planUsage(workspace.id);
  const isOwner = member.role === "OWNER";
  const paid = plan.id !== "free";

  return (
    <section className="flex flex-col gap-4">
      <div>
        <p className="text-sm">
          <Link href={`/${slug}/settings`} className="underline">
            Settings
          </Link>
        </p>
        <h1 className="text-2xl font-semibold">Billing</h1>
      </div>

      {checkout === "success" && (
        <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
          {paid ? "Thank you! Your plan is active." : "Payment received. Activating your plan: refresh in a few seconds."}
        </p>
      )}
      {checkout === "cancelled" && <p className="rounded-lg bg-neutral-100 p-3 text-sm">Checkout cancelled. You haven&apos;t been charged.</p>}
      {typeof error === "string" && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {ERRORS[error] ?? ERRORS.failed}
        </p>
      )}

      <div className="rounded-xl border border-neutral-200 p-4">
        <p className="text-sm text-neutral-600">Current plan</p>
        <p className="text-xl font-semibold">{plan.name}</p>
        {subscription && (
          <p className="text-sm text-neutral-600">
            {subscription.status === "PAST_DUE" && <strong className="text-red-700">Payment failed: update your card. </strong>}
            {subscription.currentPeriodEnd &&
              (subscription.cancelAtPeriodEnd ? `Ends ${formatDay(subscription.currentPeriodEnd)}` : `Renews ${formatDay(subscription.currentPeriodEnd)}`)}
          </p>
        )}
      </div>

      <h2 className="font-semibold">Usage</h2>
      <ul className="flex flex-col gap-3">
        {usage.map((u) => (
          <li key={u.label} className="text-sm">
            <div className="flex justify-between">
              <span>{u.label}</span>
              <span>{u.limit === null ? `${u.used} (unlimited)` : `${u.used} of ${u.limit}`}</span>
            </div>
            {u.limit !== null && (
              <meter aria-label={u.label} min={0} max={u.limit} value={Math.min(u.used, u.limit)} className="h-2 w-full" />
            )}
          </li>
        ))}
      </ul>

      {!isOwner && <p className="text-sm text-neutral-600">Only the library&apos;s owner can change the plan.</p>}

      {isOwner && paid && (
        <form action={portalAction}>
          <input type="hidden" name="workspace" value={slug} />
          <button className="h-12 w-full rounded-lg bg-neutral-900 font-medium text-white">Manage billing</button>
        </form>
      )}

      {isOwner && !paid && (
        <>
          <h2 className="font-semibold">Upgrade</h2>
          <ul className="flex flex-col gap-3">
            {PAID_PLAN_IDS.map((id) => {
              const def = PLANS.find((p) => p.id === id)!;
              return (
                <li key={id} className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-4">
                  <p className="font-semibold">{def.name}</p>
                  <p className="text-sm text-neutral-600">
                    {def.maxCopies === null ? "Unlimited books" : `${def.maxCopies} books`},{" "}
                    {def.maxMembers === null ? "unlimited members" : `${def.maxMembers} members`}, {def.monthlyCoverScans} cover scans a month
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {(["month", "year"] as const).map((interval) => {
                      const available = priceFor(id, interval) !== null;
                      return (
                        <form key={interval} action={checkoutAction}>
                          <input type="hidden" name="workspace" value={slug} />
                          <input type="hidden" name="plan" value={id} />
                          <input type="hidden" name="interval" value={interval} />
                          <button
                            disabled={!available}
                            title={available ? undefined : "Not available yet"}
                            className="h-11 w-full rounded-lg border border-neutral-900 font-medium disabled:border-neutral-300 disabled:text-neutral-400"
                          >
                            {interval === "month" ? "Monthly" : "Yearly"}
                            <span className="sr-only"> {def.name}</span>
                          </button>
                        </form>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-neutral-500">You&apos;ll see the price on the secure Stripe checkout page before you pay.</p>
        </>
      )}
    </section>
  );
}
