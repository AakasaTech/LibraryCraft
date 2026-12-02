import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy Policy", alternates: { canonical: "/privacy" } };

export default function Privacy() {
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <h1 className="text-3xl font-bold tracking-tight">Privacy Policy</h1>
      <p role="note" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        Draft placeholder, not legal advice. Have this policy reviewed before launch.
      </p>
      <h2 className="text-xl font-semibold">What we store</h2>
      <p>Your email address and name (from Google, if you use it), the libraries you create, and the books, shelves, borrowers and loans you record.</p>
      <h2 className="text-xl font-semibold">Who we share it with</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Stripe processes payments. We never see or store card numbers.</li>
        <li>Resend sends our emails (sign-in links, invitations, overdue reminders).</li>
        <li>Open Library and Google Books receive the ISBNs you look up, but nothing that identifies you.</li>
        <li>Our hosting and database providers store the data on our behalf.</li>
        <li>If error tracking is enabled, technical error details are sent to Sentry.</li>
      </ul>
      <h2 className="text-xl font-semibold">Camera</h2>
      <p>The scanner uses your camera inside your browser to read barcodes. Video is not recorded or uploaded.</p>
      <h2 className="text-xl font-semibold">Your choices</h2>
      <p>You can ask us to export or delete your data at any time: hello@librarycraft.aakasa.dev.</p>
    </main>
  );
}
