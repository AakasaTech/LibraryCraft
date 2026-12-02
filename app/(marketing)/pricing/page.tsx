import type { Metadata } from "next";
import Link from "next/link";
import { PLANS, type Feature } from "@/lib/billing/plans";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Free for up to 300 books. Paid plans lift the limit and add bulk scanning, CSV import and borrower reminders.",
  alternates: { canonical: "/pricing" },
};

const FEATURE_LABEL: Record<Feature, string> = {
  bulkScan: "Bulk scanning",
  csv: "CSV import and export",
  borrowerReminders: "Borrower reminders",
  coverScan: "Cover scanning",
  orgTools: "Organisation tools",
};

const count = (n: number | null, noun: string) => (n === null ? `Unlimited ${noun}` : `Up to ${n} ${noun}`);

export default function Pricing() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-3xl font-bold tracking-tight">Pricing</h1>
      <p className="mt-2 text-neutral-700">Start free. Paid plan prices are shown at checkout.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PLANS.map((plan) => (
          <section key={plan.id} className="flex flex-col rounded-xl border border-neutral-200 p-5">
            <h2 className="text-xl font-semibold">{plan.name}</h2>
            <p className="mt-1 text-sm text-neutral-600">{plan.id === "free" ? "Free" : "Pricing shown at checkout"}</p>
            <ul className="mt-4 flex-1 space-y-1.5 text-sm">
              <li>{count(plan.maxCopies, "books")}</li>
              <li>{count(plan.maxMembers, "members")}</li>
              <li>{plan.monthlyCoverScans} cover scans a month</li>
              {plan.features
                .filter((f) => f !== "coverScan")
                .map((f) => (
                  <li key={f}>{FEATURE_LABEL[f]}</li>
                ))}
            </ul>
            <Link href="/sign-in" className="mt-5 flex min-h-11 items-center justify-center rounded-lg bg-neutral-900 font-medium text-white">
              {plan.id === "free" ? "Get started" : "Choose after sign-in"}
            </Link>
          </section>
        ))}
      </div>
    </main>
  );
}
