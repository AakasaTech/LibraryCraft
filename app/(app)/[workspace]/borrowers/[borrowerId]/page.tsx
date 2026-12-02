import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/auth/guards";
import { displayBook } from "@/lib/catalogue/display";
import { formatDay, isOverdue } from "@/lib/lending/overdue";
import { BORROWER_ERRORS, BorrowerFields } from "@/components/loans/borrower-fields";
import { updateBorrowerAction } from "../actions";

export default async function BorrowerPage({ params, searchParams }: PageProps<"/[workspace]/borrowers/[borrowerId]">) {
  const { workspace: slug, borrowerId } = await params;
  const { saved, error } = await searchParams;
  const { db, member } = await requireMember(slug);
  const borrower = await db.borrower.findUnique({
    where: { id: borrowerId },
    include: {
      loans: {
        include: { copy: { include: { edition: { select: { title: true, authors: true } } } } },
        orderBy: [{ lentAt: "desc" }, { id: "asc" }],
      },
    },
  });
  if (!borrower) notFound();
  const now = new Date();

  return (
    <section className="flex flex-col gap-4">
      <div>
        <p className="text-sm">
          <Link href={`/${slug}/borrowers`} className="underline">
            Borrowers
          </Link>
        </p>
        <h1 className="text-2xl font-semibold">{borrower.name}</h1>
      </div>
      {saved && (
        <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
          Borrower saved.
        </p>
      )}
      {typeof error === "string" && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {BORROWER_ERRORS[error] ?? BORROWER_ERRORS.failed}
        </p>
      )}

      <h2 className="font-semibold">Loan history</h2>
      {borrower.loans.length === 0 ? (
        <p className="text-sm text-neutral-600">Nothing borrowed yet.</p>
      ) : (
        <ul className="divide-y divide-neutral-200 text-sm">
          {borrower.loans.map((loan) => {
            const late = !loan.returnedAt && isOverdue(loan.dueAt, now);
            return (
              <li key={loan.id} className="flex flex-col py-2">
                <Link href={`/${slug}/books/${loan.copyId}`} className="font-medium underline">
                  {displayBook(loan.copy).title}
                </Link>
                <span className={late ? "font-medium text-red-700" : "text-neutral-600"}>
                  Lent {formatDay(loan.lentAt)}
                  {loan.returnedAt
                    ? ` · returned ${formatDay(loan.returnedAt)}`
                    : loan.dueAt
                      ? ` · due ${formatDay(loan.dueAt)}${late ? " (overdue)" : ""}`
                      : " · on loan"}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {member.role !== "VIEWER" && (
        <form action={updateBorrowerAction} aria-label="Edit borrower" className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-4">
          <h2 className="font-semibold">Edit</h2>
          <input type="hidden" name="workspace" value={slug} />
          <input type="hidden" name="borrowerId" value={borrower.id} />
          <BorrowerFields defaults={borrower} full />
          <button className="h-12 rounded-lg bg-neutral-900 font-medium text-white">Save borrower</button>
        </form>
      )}
    </section>
  );
}
