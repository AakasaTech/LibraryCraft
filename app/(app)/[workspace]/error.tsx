"use client";
import Link from "next/link";

// Shown when a page throws, e.g. a viewer typing /scan (ForbiddenError). Next.js hides server error messages in
// production, so this can't tell "no permission" from other failures: the text covers both. Details are in the server log.
export default function WorkspaceError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="flex flex-col items-start gap-3">
      <h1 className="text-2xl font-semibold">We couldn&apos;t open that.</h1>
      <p className="text-neutral-600">You may not have permission for this page. Ask the library&apos;s owner if you need more access, or try again.</p>
      <div className="flex gap-2">
        <button onClick={reset} className="h-11 rounded-lg border border-neutral-300 px-4 font-medium">
          Try again
        </button>
        <Link href="/" className="flex h-11 items-center rounded-lg border border-neutral-300 px-4 font-medium">
          My libraries
        </Link>
      </div>
    </section>
  );
}
