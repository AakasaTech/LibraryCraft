import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-neutral-700">That page doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <Link href="/" className="flex min-h-12 items-center justify-center rounded-lg bg-neutral-900 font-medium text-white">
        Go home
      </Link>
    </main>
  );
}
