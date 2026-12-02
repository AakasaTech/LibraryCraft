import Link from "next/link";

export default function MarketingLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex min-h-11 items-center text-lg font-semibold">
          LibraryCraft
        </Link>
        <nav className="flex items-center gap-1 text-sm font-medium">
          <Link href="/pricing" className="flex min-h-11 items-center px-3">
            Pricing
          </Link>
          <Link href="/sign-in" className="flex min-h-11 items-center rounded-lg bg-neutral-900 px-4 text-white">
            Sign in
          </Link>
        </nav>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-neutral-200 px-4 py-4 text-sm text-neutral-600">
        <span>&copy; {new Date().getFullYear()} Aakasa Digital</span>
        <nav className="flex">
          <Link href="/terms" className="flex min-h-11 items-center px-3">
            Terms
          </Link>
          <Link href="/privacy" className="flex min-h-11 items-center px-3">
            Privacy
          </Link>
        </nav>
      </footer>
    </>
  );
}
