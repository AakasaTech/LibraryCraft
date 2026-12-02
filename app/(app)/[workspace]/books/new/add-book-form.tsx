"use client";
import Link from "next/link";
import { useActionState } from "react";
import { ConfirmCard } from "@/components/books/confirm-card";
import { lookupAction, saveCopyAction, type FormState, type LookupState } from "../actions";

type Props = { workspace: string; shelves: { id: string; label: string }[]; defaultShelfId?: string };

const primary = "h-12 rounded-lg bg-neutral-900 px-4 font-medium text-white disabled:opacity-60";

export function AddBookForm({ workspace, shelves, defaultShelfId }: Props) {
  const [lookup, lookupFormAction, looking] = useActionState<LookupState, FormData>(lookupAction, { status: "idle" });
  const [save, saveFormAction, saving] = useActionState<FormState, FormData>(saveCopyAction, {});

  return (
    <div className="flex flex-col gap-6">
      <form action={lookupFormAction} className="flex flex-col gap-2">
        <input type="hidden" name="workspace" value={workspace} />
        <label htmlFor="isbn" className="text-sm font-medium">
          ISBN
        </label>
        <div className="flex gap-2">
          <input
            id="isbn"
            name="isbn"
            required
            inputMode="numeric"
            autoComplete="off"
            defaultValue={lookup.status === "idle" ? "" : lookup.isbn}
            placeholder="978…"
            className="h-12 min-w-0 flex-1 rounded-lg border border-neutral-300 px-3"
          />
          <button disabled={looking} className={primary}>
            {looking ? "Looking up…" : "Look up"}
          </button>
        </div>
        {lookup.status === "invalid" && (
          <p role="alert" className="text-sm text-red-600">
            That isn&apos;t a valid ISBN. Check the 10 or 13 digits and try again.
          </p>
        )}
        {lookup.status === "rate-limited" && (
          <p role="alert" className="text-sm text-red-600">
            Too many lookups in a short time. Wait a minute and try again.
          </p>
        )}
        {lookup.status === "not-found" && (
          <p role="alert" className="text-sm text-neutral-700">
            We couldn&apos;t find that ISBN in Open Library or Google Books.{" "}
            <Link
              href={`/${workspace}/books/new/manual?isbn=${encodeURIComponent(lookup.isbn)}`}
              className="font-medium underline"
            >
              Add it by hand
            </Link>
          </p>
        )}
      </form>

      {lookup.status === "found" && (
        <ConfirmCard
          key={lookup.edition.id}
          workspace={workspace}
          found={lookup}
          shelves={shelves}
          defaultShelfId={defaultShelfId}
          action={saveFormAction}
          pending={saving}
          state={save}
        />
      )}
    </div>
  );
}
