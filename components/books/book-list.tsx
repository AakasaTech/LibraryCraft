import Link from "next/link";
import { displayBook, type CopyOverrides } from "@/lib/catalogue/display";
import { BookCover } from "./book-cover";

export type BookListItem = Partial<CopyOverrides> & {
  id: string;
  edition: { title: string; authors: string[]; coverUrl: string | null };
  shelf: { name: string } | null;
  /** The open loan, if any (query with `loans: openLoanInclude`). */
  loans?: { borrower: { name: string } }[];
};

function OnLoanBadge({ name }: { name?: string }) {
  return (
    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
      {name ? `On loan to ${name}` : "On loan"}
    </span>
  );
}

export function BookList({
  slug,
  copies,
  view,
  gaps = false,
}: {
  slug: string;
  copies: BookListItem[];
  view: "grid" | "list";
  /** Shelf view: draw lent books as gaps, like the space they leave on the real shelf. */
  gaps?: boolean;
}) {
  if (view === "grid") {
    return (
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
        {copies.map((copy) => {
          const c = { ...copy, edition: displayBook(copy) };
          const loan = copy.loans?.[0];
          return (
            <li key={c.id}>
              <Link href={`/${slug}/books/${c.id}`} className="flex flex-col gap-1">
                <span className="relative">
                  <BookCover title={c.edition.title} coverUrl={c.edition.coverUrl} className={`w-full ${loan ? "opacity-50" : ""}`} />
                  {loan && (
                    <span className="absolute inset-x-1 bottom-1 flex justify-center">
                      <OnLoanBadge />
                    </span>
                  )}
                </span>
                <span className="line-clamp-2 text-xs font-medium">{c.edition.title}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <ul className="divide-y divide-neutral-200">
      {copies.map((copy) => {
        const c = { ...copy, edition: displayBook(copy) };
        const loan = copy.loans?.[0];
        const gap = gaps && loan;
        return (
          <li key={c.id}>
            <Link
              href={`/${slug}/books/${c.id}`}
              className={`flex min-h-14 items-center gap-3 py-2 ${gap ? "my-1 rounded-lg border-2 border-dashed border-neutral-300 px-2 text-neutral-500" : ""}`}
            >
              {gap ? (
                <span aria-hidden className="w-10 shrink-0" />
              ) : (
                <BookCover title="" coverUrl={c.edition.coverUrl} className="w-10" />
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{c.edition.title}</span>
                <span className="truncate text-sm text-neutral-600">
                  {[c.edition.authors.join(", "), !gaps && c.shelf?.name].filter(Boolean).join(" · ")}
                </span>
              </span>
              {loan && <OnLoanBadge name={gap ? loan.borrower.name : undefined} />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
