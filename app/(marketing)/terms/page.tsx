import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms of Service", alternates: { canonical: "/terms" } };

export default function Terms() {
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <h1 className="text-3xl font-bold tracking-tight">Terms of Service</h1>
      <p role="note" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        Draft placeholder, not legal advice. Have these terms reviewed before launch.
      </p>
      <h2 className="text-xl font-semibold">Using LibraryCraft</h2>
      <p>LibraryCraft is provided by Aakasa Digital. By creating an account you agree to use it lawfully and to keep your sign-in secure.</p>
      <h2 className="text-xl font-semibold">Your data</h2>
      <p>You own the information you put into your library. You can export or delete it. We use it only to run the service.</p>
      <h2 className="text-xl font-semibold">Subscriptions</h2>
      <p>Paid plans renew until cancelled. You can cancel any time from the billing page; the plan stays active until the end of the paid period.</p>
      <h2 className="text-xl font-semibold">Availability</h2>
      <p>The service is provided as is. We work to keep it available but don&apos;t guarantee uninterrupted access.</p>
      <h2 className="text-xl font-semibold">Contact</h2>
      <p>Questions: hello@librarycraft.aakasa.dev</p>
    </main>
  );
}
