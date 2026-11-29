export const dynamic = "force-static";

export default function OfflinePage() {
  return (
    <main className="mx-auto flex max-w-sm flex-1 flex-col justify-center gap-2 p-6 text-center">
      <h1 className="text-2xl font-semibold">You&apos;re offline</h1>
      <p className="text-neutral-600">LibraryCraft needs a connection to look up and save books. Reconnect and try again.</p>
    </main>
  );
}
