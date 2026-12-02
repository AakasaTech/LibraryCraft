import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/auth/guards";
import { displayBook } from "@/lib/catalogue/display";
import { listShelfOptions } from "@/lib/catalogue/shelves";
import { BookCover } from "@/components/books/book-cover";
import { READ_STATUSES, ReadStatusSelect, ShelfSelect } from "@/components/books/book-fields";
import { formatDay, isOverdue, defaultDueInput } from "@/lib/lending/overdue";
import { shelfPath } from "@/lib/lending/loans";
import { LEND_ERRORS, LendForm } from "@/components/loans/lend-form";
import { workspaceHasFeature } from "@/lib/billing/limits";
import { LoanActions } from "@/components/loans/loan-actions";
import { deleteCopyAction, updateCopyAction } from "../actions";

export default async function BookPage({ params, searchParams }: PageProps<"/[workspace]/books/[copyId]">) {
  const { workspace: slug, copyId } = await params;
  const { added, saved, error, lent, returned, loanError, lend } = await searchParams;
  const { db, member, workspace } = await requireMember(slug);
  const copy = await db.copy.findUnique({
    where: { id: copyId },
    include: {
      edition: true,
      shelf: { include: { bookcase: { include: { room: true } } } },
      loans: { include: { borrower: true }, orderBy: [{ lentAt: "desc" }, { id: "asc" }] },
    },
  });
  if (!copy) notFound();
  const canEdit = member.role !== "VIEWER";
  const shelves = canEdit ? await listShelfOptions(db) : [];
  const edition = displayBook(copy);
  const location = copy.shelf ? shelfPath(copy.shelf) : "Not on a shelf";
  const openLoan = copy.loans.find((l) => !l.returnedAt);
  const now = new Date();
  const canMessage = openLoan ? await workspaceHasFeature(workspace.id, "borrowerReminders") : false;
  const borrowers =
    canEdit && !openLoan ? await db.borrower.findMany({ select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }) : [];

  return (
    <section className="flex flex-col gap-4">
      {added && <Banner>Book added.</Banner>}
      {saved && <Banner>Changes saved.</Banner>}
      {lent && openLoan && <Banner>Lent to {openLoan.borrower.name}.</Banner>}
      {returned && !openLoan && <Banner>Returned. Put it back on: {location}.</Banner>}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          We couldn&apos;t save your changes. The shelf may have been removed; refresh and try again.
        </p>
      )}
      {typeof loanError === "string" && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {LEND_ERRORS[loanError] ?? LEND_ERRORS.failed}
        </p>
      )}
      <div className="flex gap-4">
        <BookCover title={edition.title} coverUrl={edition.coverUrl} className="w-28" />
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">{edition.title}</h1>
          {edition.subtitle && <p className="text-sm text-neutral-600">{edition.subtitle}</p>}
          <p className="text-sm">{edition.authors.join(", ") || "Unknown author"}</p>
          <p className="text-sm text-neutral-600">
            {[edition.publisher, edition.year, edition.pages && `${edition.pages} pages`].filter(Boolean).join(" · ")}
          </p>
          {edition.isbn13 && <p className="text-xs text-neutral-500">ISBN {edition.isbn13}</p>}
        </div>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-neutral-500">Shelf</dt>
        <dd>
          {copy.shelf ? (
            <Link href={`/${slug}/shelves/${copy.shelf.id}`} className="underline">
              {location}
            </Link>
          ) : (
            location
          )}
        </dd>
        <dt className="text-neutral-500">Status</dt>
        <dd>{READ_STATUSES.find((s) => s.value === copy.readStatus)?.label}</dd>
      </dl>

      {openLoan ? (
        <div
          aria-label="On loan"
          className={`flex flex-col gap-3 rounded-xl border p-4 ${isOverdue(openLoan.dueAt, now) ? "border-red-300 bg-red-50" : "border-amber-300 bg-amber-50"}`}
        >
          <div className="text-sm">
            <p className="font-semibold">
              On loan to{" "}
              <Link href={`/${slug}/borrowers/${openLoan.borrowerId}`} className="underline">
                {openLoan.borrower.name}
              </Link>
            </p>
            <p>
              Lent {formatDay(openLoan.lentAt)}
              {openLoan.dueAt && ` · due ${formatDay(openLoan.dueAt)}`}
              {isOverdue(openLoan.dueAt, now) && <strong className="text-red-700"> · Overdue</strong>}
            </p>
            {openLoan.notes && <p className="text-neutral-600">{openLoan.notes}</p>}
          </div>
          <LoanActions slug={slug} loan={openLoan} title={edition.title} libraryName={workspace.name} from="book" canEdit={canEdit} canMessage={canMessage} />
        </div>
      ) : (
        canEdit && (
          <LendForm slug={slug} copyId={copy.id} borrowers={borrowers} defaultDue={defaultDueInput(now)} open={typeof loanError === "string" || lend === "1"} />
        )
      )}

      {copy.loans.some((l) => l.returnedAt) && (
        <details className="rounded-xl border border-neutral-200 p-4 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">Loan history</summary>
          <ul className="divide-y divide-neutral-200">
            {copy.loans
              .filter((l) => l.returnedAt)
              .map((l) => (
                <li key={l.id} className="py-2">
                  <Link href={`/${slug}/borrowers/${l.borrowerId}`} className="font-medium underline">
                    {l.borrower.name}
                  </Link>{" "}
                  <span className="text-neutral-600">
                    {formatDay(l.lentAt)} – {formatDay(l.returnedAt!)}
                  </span>
                </li>
              ))}
          </ul>
        </details>
      )}

      {canEdit && (
        <>
          <form action={updateCopyAction} aria-label="Edit book" className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-4">
            <h2 className="font-semibold">Edit</h2>
            <input type="hidden" name="workspace" value={slug} />
            <input type="hidden" name="copyId" value={copy.id} />
            <ShelfSelect shelves={shelves} defaultValue={copy.shelfId} />
            <ReadStatusSelect defaultValue={copy.readStatus} />
            <label className="flex flex-col gap-1 text-sm font-medium">
              Condition
              <input name="condition" defaultValue={copy.condition ?? ""} maxLength={100} className="h-11 rounded-lg border border-neutral-300 px-3" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Notes
              <textarea name="notes" defaultValue={copy.notes ?? ""} maxLength={2000} rows={3} className="rounded-lg border border-neutral-300 p-3" />
            </label>
            <button className="h-12 rounded-lg bg-neutral-900 font-medium text-white">Save changes</button>
          </form>

          <details className="rounded-xl border border-red-200 p-4">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium text-red-700">Delete this book</summary>
            <form action={deleteCopyAction} className="mt-2 flex flex-col gap-2">
              <input type="hidden" name="workspace" value={slug} />
              <input type="hidden" name="copyId" value={copy.id} />
              <p className="text-sm text-neutral-600">This removes the book from your library. It can&apos;t be undone.</p>
              <button className="h-11 rounded-lg bg-red-700 font-medium text-white">Yes, delete it</button>
            </form>
          </details>
        </>
      )}
    </section>
  );
}

function Banner({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
      {children}
    </p>
  );
}
