import { lendAction } from "@/app/(app)/[workspace]/loans/actions";
import { BorrowerFields } from "./borrower-fields";

export const LEND_ERRORS: Record<string, string> = {
  invalid: "Please check the form and try again.",
  due: "That due date isn't valid. Pick a date, or leave it empty for no due date.",
  borrower: "Enter the new borrower's name. The email, if you add one, must be a valid address.",
  "on-loan": "This book is already on loan. Mark it returned first.",
  "not-found": "That book or borrower no longer exists. Refresh and try again.",
  failed: "Something went wrong lending the book. Please try again.",
};

/** Lend a copy: pick a borrower (or add one), due date (default +14 days), notes. */
export function LendForm({
  slug,
  copyId,
  borrowers,
  defaultDue,
  open,
}: {
  slug: string;
  copyId: string;
  borrowers: { id: string; name: string }[];
  defaultDue: string;
  open?: boolean;
}) {
  return (
    <details id="lend" open={open} className="rounded-xl border border-neutral-200 p-4">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium">Lend this book</summary>
      <form action={lendAction} aria-label="Lend book" className="group mt-2 flex flex-col gap-3">
        <input type="hidden" name="workspace" value={slug} />
        <input type="hidden" name="copyId" value={copyId} />
        <label className="flex flex-col gap-1 text-sm font-medium">
          Borrower
          <select
            name="borrowerId"
            required
            defaultValue={borrowers.length ? "" : "new"}
            className="h-11 rounded-lg border border-neutral-300 bg-white px-3 font-normal"
          >
            {borrowers.length > 0 && (
              <option value="" disabled>
                Choose a borrower
              </option>
            )}
            {borrowers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
            <option value="new">+ New borrower</option>
          </select>
        </label>
        {/* Shown only while "+ New borrower" is selected (CSS :has, so it works before JS loads). */}
        <fieldset className="hidden flex-col gap-3 rounded-lg bg-neutral-50 p-3 group-has-[option[value=new]:checked]:flex">
          <legend className="sr-only">New borrower</legend>
          <BorrowerFields prefix="new-" required={false} />
        </fieldset>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Due back
          <input name="dueAt" type="date" defaultValue={defaultDue} className="h-11 rounded-lg border border-neutral-300 px-3 font-normal" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Notes
          <textarea name="notes" maxLength={2000} rows={2} className="rounded-lg border border-neutral-300 p-3 font-normal" />
        </label>
        <button className="h-12 rounded-lg bg-neutral-900 font-medium text-white">Lend</button>
      </form>
    </details>
  );
}
