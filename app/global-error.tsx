"use client";

// Replaces the root layout when it crashes, so it needs its own <html> and no Tailwind-dependent layout.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, textAlign: "center" }}>
        <main style={{ maxWidth: 360, padding: 24 }}>
          <h1>Something went wrong</h1>
          <p>Please try again.</p>
          <button onClick={reset} style={{ minHeight: 48, padding: "0 24px", fontSize: 16 }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
