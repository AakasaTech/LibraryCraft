"use client";
import Link from "next/link";
import { BookCover } from "@/components/books/book-cover";
import { ReadStatusSelect, ShelfSelect } from "@/components/books/book-fields";
import type { FormState, LookupState } from "@/app/(app)/[workspace]/books/actions";

type Found = Extract<LookupState, { status: "found" }>;

const input = "h-11 w-full min-w-0 rounded-lg border border-neutral-300 px-3 font-normal";

/** Lookup result → check or fix the details → pick a shelf → save. Edits are stored on this copy only. */
export function ConfirmCard({
  workspace,
  found,
  shelves,
  defaultShelfId,
  action,
  pending,
  state,
}: {
  workspace: string;
  found: Found;
  shelves: { id: string; label: string }[];
  defaultShelfId?: string | null;
  action: (formData: FormData) => void;
  pending: boolean;
  state: FormState;
}) {
  const { edition, duplicates } = found;
  return (
    <form action={action} aria-label="Confirm book" className="flex flex-col gap-4 rounded-xl border border-neutral-200 p-4">
      <input type="hidden" name="workspace" value={workspace} />
      <input type="hidden" name="editionId" value={edition.id} />
      <input type="hidden" name="editionTitle" value={edition.title} />
      <div className="flex gap-4">
        <BookCover title={edition.title} coverUrl={edition.coverUrl} />
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">{edition.title}</h2>
          {edition.subtitle && <p className="text-sm text-neutral-600">{edition.subtitle}</p>}
          <p className="text-sm">{edition.authors.join(", ") || "Unknown author"}</p>
          <p className="text-sm text-neutral-600">{[edition.publisher, edition.year].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      {duplicates > 0 && (
        <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          You already have {duplicates === 1 ? "a copy" : `${duplicates} copies`} of this book. You can still add another.
        </p>
      )}
      <details className="rounded-lg border border-neutral-200 px-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Edit details</summary>
        <div className="flex flex-col gap-3 pb-3">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Title
            <input name="title" defaultValue={edition.title} required maxLength={300} className={input} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Subtitle
            <input name="subtitle" defaultValue={edition.subtitle ?? ""} maxLength={300} className={input} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Authors (comma-separated)
            <input name="authors" defaultValue={edition.authors.join(", ")} maxLength={500} className={input} />
          </label>
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-2">
            <label className="flex flex-col gap-1 text-sm font-medium">
              Publisher
              <input name="publisher" defaultValue={edition.publisher ?? ""} maxLength={200} className={input} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Year
              <input name="year" defaultValue={edition.year ?? ""} inputMode="numeric" pattern="[0-9]{1,4}" className={input} />
            </label>
          </div>
        </div>
      </details>
      <ShelfSelect shelves={shelves} defaultValue={defaultShelfId} />
      <ReadStatusSelect />
      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
          {state.upgrade && (
            <>
              {" "}
              <Link href={`/${workspace}/settings`} className="font-medium underline">
                See plans
              </Link>
            </>
          )}
        </p>
      )}
      <button disabled={pending} className="h-12 rounded-lg bg-neutral-900 px-4 font-medium text-white disabled:opacity-60">
        {pending ? "Saving…" : "Save book"}
      </button>
    </form>
  );
}
