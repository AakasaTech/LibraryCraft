"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="text-neutral-700">We&apos;ve been told about it. Please try again.</p>
      <button onClick={reset} className="min-h-12 rounded-lg bg-neutral-900 font-medium text-white">
        Try again
      </button>
    </main>
  );
}
