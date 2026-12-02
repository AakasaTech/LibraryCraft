import { returnAction } from "@/app/(app)/[workspace]/loans/actions";
import { borrowerMessageLink } from "@/lib/lending/message";

type Props = {
  slug: string;
  loan: { id: string; dueAt: Date | null; borrower: { name: string; phone: string | null; email: string | null } };
  title: string;
  libraryName: string;
  from: "loans" | "book";
  canEdit: boolean;
  /** The plan includes borrowerReminders (Pro and above). */
  canMessage: boolean;
};

/** "Returned" and "Message borrower" buttons for an open loan. */
export function LoanActions({ slug, loan, title, libraryName, from, canEdit, canMessage }: Props) {
  const message = canMessage ? borrowerMessageLink(loan.borrower, title, loan.dueAt, libraryName) : null;
  return (
    <div className="flex flex-wrap gap-2">
      {canEdit && (
        <form action={returnAction}>
          <input type="hidden" name="workspace" value={slug} />
          <input type="hidden" name="loanId" value={loan.id} />
          <input type="hidden" name="from" value={from} />
          <button aria-label={`Returned: ${title}`} className="h-11 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white">
            Returned
          </button>
        </form>
      )}
      {!canMessage && <p className="flex min-h-11 items-center text-sm text-neutral-500">Messaging borrowers is part of Pro.</p>}
      {message && (
        <a
          href={message}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-11 items-center rounded-lg border border-neutral-300 px-4 text-sm font-medium"
        >
          Message {loan.borrower.name.split(/\s+/)[0]}
        </a>
      )}
    </div>
  );
}
