import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/config";
import { listUserWorkspaces } from "@/lib/db/workspaces";

export const metadata: Metadata = {
  title: { absolute: "LibraryCraft: catalogue your home library" },
  description: "Scan ISBNs to add books, organise them on shelves, and keep track of who borrowed what.",
  alternates: { canonical: "/" },
};

const FEATURES = [
  { title: "Scan to add", body: "Point your phone at a barcode. LibraryCraft looks up the title, author and cover and adds the book in seconds." },
  { title: "Shelves that match your home", body: "Rooms, bookcases and shelves. Scan a shelf to move books onto it, and always know where a book lives." },
  { title: "Lending, remembered", body: "Record who has which book and when it's due. Get a daily email when something is overdue." },
];

const FAQ = [
  { q: "Do I need a special scanner?", a: "No. LibraryCraft uses your phone's camera in the browser. A USB or Bluetooth barcode scanner also works." },
  { q: "Can I install it on my phone?", a: "Yes. Open the site in your browser and choose Add to Home Screen. It then works like an app." },
  { q: "Where does the book information come from?", a: "Open Library first, then Google Books. If neither knows a book, you can add it by hand." },
  { q: "What does it cost?", a: "The Free plan holds up to 300 books. Paid plans lift the limit and add bulk scanning, CSV and reminders. See the pricing page." },
  { q: "Who can see my library?", a: "Only the people you invite. Each library is private to its members." },
];

export default async function Landing() {
  const session = await auth();
  if (session?.user?.id) {
    const [first] = await listUserWorkspaces(session.user.id);
    redirect(first ? `/${first.slug}` : "/onboarding");
  }

  return (
    <main>
      <section className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-2 md:items-center md:py-16">
        <div className="flex flex-col gap-4">
          <h1 className="text-4xl font-bold tracking-tight md:text-5xl">Know every book you own.</h1>
          <p className="text-lg text-neutral-700">Scan ISBNs to build your catalogue, organise it on shelves, and track what you&apos;ve lent out.</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/sign-in" className="flex min-h-12 items-center rounded-lg bg-neutral-900 px-6 font-medium text-white">
              Get started free
            </Link>
            <Link href="/pricing" className="flex min-h-12 items-center rounded-lg border border-neutral-300 px-6 font-medium">
              See pricing
            </Link>
          </div>
        </div>
        <ScanDemo />
      </section>

      <section className="mx-auto grid max-w-5xl gap-4 px-4 py-8 md:grid-cols-3">
        {FEATURES.map((f) => (
          <div key={f.title} className="rounded-xl border border-neutral-200 p-5">
            <h2 className="text-lg font-semibold">{f.title}</h2>
            <p className="mt-2 text-neutral-700">{f.body}</p>
          </div>
        ))}
      </section>

      <section className="mx-auto max-w-5xl px-4 py-8">
        <div className="rounded-xl bg-neutral-100 p-6 text-center">
          <h2 className="text-xl font-semibold">Free for up to 300 books</h2>
          <p className="mt-1 text-neutral-700">Upgrade when your library outgrows it.</p>
          <Link href="/pricing" className="mt-3 inline-flex min-h-11 items-center font-medium underline">
            Compare plans
          </Link>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-8">
        <h2 className="mb-3 text-2xl font-semibold">Questions</h2>
        <div className="divide-y divide-neutral-200 border-y border-neutral-200">
          {FAQ.map((item) => (
            <details key={item.q} className="group py-1">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium">{item.q}</summary>
              <p className="pb-3 text-neutral-700">{item.a}</p>
            </details>
          ))}
        </div>
      </section>
    </main>
  );
}

/** A book with a barcode and a sweeping scan line. Pure CSS/SVG: no camera, no script. */
function ScanDemo() {
  return (
    <div role="img" aria-label="A book's barcode being scanned" className="relative mx-auto w-full max-w-xs overflow-hidden rounded-2xl bg-neutral-900 p-6">
      <svg viewBox="0 0 200 260" className="w-full" aria-hidden="true">
        <rect x="10" y="10" width="180" height="240" rx="8" fill="#fafafa" />
        <rect x="10" y="10" width="18" height="240" rx="6" fill="#d4d4d4" />
        <rect x="45" y="30" width="125" height="14" rx="3" fill="#171717" />
        <rect x="45" y="52" width="90" height="8" rx="3" fill="#737373" />
        <rect x="45" y="170" width="125" height="60" rx="4" fill="#fff" stroke="#d4d4d4" />
        {Array.from({ length: 24 }, (_, i) => (
          <rect key={i} x={52 + i * 4.8} y="178" width={i % 3 === 0 ? 3 : 1.6} height="34" fill="#171717" />
        ))}
      </svg>
      <div className="scan-line pointer-events-none absolute inset-x-6 h-0.5 bg-red-500 shadow-[0_0_12px_2px_rgba(239,68,68,0.8)]" />
      <style>{`
        .scan-line { top: 25%; animation: scan 2.4s ease-in-out infinite alternate; }
        @keyframes scan { to { top: 78%; } }
        @media (prefers-reduced-motion: reduce) { .scan-line { animation: none; top: 60%; } }
      `}</style>
    </div>
  );
}
