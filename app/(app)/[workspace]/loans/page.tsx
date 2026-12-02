import Link from "next/link";
import { requireMember } from "@/lib/auth/guards";
import { displayBook } from "@/lib/catalogue/display";
import { shelfPath, shelfPathInclude } from "@/lib/lending/loans";
import { daysOverdue, formatDay, isOverdue } from "@/lib/lending/overdue";
import { workspaceHasFeature } from "@/lib/billing/limits";
import { LoanActions } from "@/components/loans/loan-actions";
import { LoanScanner } from "./loan-scanner";

const book = { include: { edition: { select: { title: true, authors: true } }, shelf: shelfPathInclude } } as const;

export default async function LoansPage({ params, searchParams }: PageProps<"/[workspace]/loans">) {
  const { workspace: slug } = await params;
  const { returned } = await searchParams;
  const { db, member, workspace } = await requireMember(slug);
  const canEdit = member.role !== "VIEWER";
  const now = new Date();
  const canMessage = await workspaceHasFeature(workspace.id, "borrowerReminders");

  const [open, history, justReturned] = await Promise.all([
    db.loan.findMany({
      where: { returnedAt: null },
      include: { borrower: true, copy: book },
      // No due date sorts last.
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { lentAt: "asc" }, { id: "asc" }],
    }),
    db.loan.findMany({
      where: { returnedAt: { not: null } },
      include: { borrower: { select: { name: true } }, copy: book },
      orderBy: [{ returnedAt: "desc" }, { id: "asc" }],
      take: 50,
    }),
    typeof returned === "string" ? db.loan.findUnique({ where: { id: returned }, include: { copy: book } }) : null,
  ]);
  const overdue = open.filter((l) => isOverdue(l.dueAt, now)).length;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">Loans</h1>
        <Link href={`/${slug}/borrowers`} className="flex h-11 items-center rounded-lg border border-neutral-300 px-4 text-sm font-medium">
          Borrowers
        </Link>
      </div>

      {justReturned?.returnedAt && (
        <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
          Returned {displayBook(justReturned.copy).title}.{" "}
          {justReturned.copy.shelf ? `Put it back on: ${shelfPath(justReturned.copy.shelf)}.` : "It has no home shelf yet."}
        </p>
      )}

      {canEdit && <LoanScanner slug={slug} />}

      <h2 className="font-semibold">
        On loan ({open.length}){overdue > 0 && <span className="text-red-700"> · {overdue} overdue</span>}
      </h2>
      {open.length === 0 ? (
        <p className="text-sm text-neutral-600">Nothing is on loan. Lend a book from its page, or with &quot;Scan to lend&quot;.</p>
      ) : (
        <ul aria-label="On loan" className="flex flex-col gap-2">
          {open.map((loan) => {
            const title = displayBook(loan.copy).title;
            const late = isOverdue(loan.dueAt, now);
            const days = daysOverdue(loan.dueAt, now);
            return (
              <li key={loan.id} className={`flex flex-col gap-2 rounded-xl border p-3 ${late ? "border-red-300 bg-red-50" : "border-neutral-200"}`}>
                <div className="text-sm">
                  <Link href={`/${slug}/books/${loan.copyId}`} className="font-medium underline">
                    {title}
                  </Link>
                  <p>
                    <Link href={`/${slug}/borrowers/${loan.borrowerId}`} className="underline">
                      {loan.borrower.name}
                    </Link>
                    {" · lent "}
                    {formatDay(loan.lentAt)}
                    {loan.dueAt && ` · due ${formatDay(loan.dueAt)}`}
                  </p>
                  {late && (
                    <p className="font-semibold text-red-700">
                      Overdue by {days} {days === 1 ? "day" : "days"}
                    </p>
                  )}
                </div>
                <LoanActions slug={slug} loan={loan} title={title} libraryName={workspace.name} from="loans" canEdit={canEdit} canMessage={canMessage} />
              </li>
            );
          })}
        </ul>
      )}

      <details className="rounded-xl border border-neutral-200 p-4 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">Returned ({history.length === 50 ? "latest 50" : history.length})</summary>
        {history.length === 0 ? (
          <p className="text-neutral-600">No returns yet.</p>
        ) : (
          <ul className="divide-y divide-neutral-200">
            {history.map((loan) => (
              <li key={loan.id} className="py-2">
                <Link href={`/${slug}/books/${loan.copyId}`} className="font-medium underline">
                  {displayBook(loan.copy).title}
                </Link>{" "}
                <span className="text-neutral-600">
                  {loan.borrower.name} · {formatDay(loan.lentAt)} – {formatDay(loan.returnedAt!)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  );
}
