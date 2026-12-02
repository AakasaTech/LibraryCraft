"use client";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { ConfirmCard } from "@/components/books/confirm-card";
import { Scanner } from "@/components/scan/scanner";
import { lookupAction, scanSaveAction, shelfScanAction, type LookupState, type ScanSaveState } from "../books/actions";

type Shelf = { id: string; label: string };
type LogEntry = { id: number; text: string; href?: string };

export function ScanFlow({
  workspace,
  shelves,
  defaultShelfId,
  target,
}: {
  workspace: string;
  shelves: Shelf[];
  defaultShelfId?: string;
  /** "Scan onto this shelf" mode. */
  target?: Shelf;
}) {
  const [lookup, setLookup] = useState<LookupState>({ status: "idle" });
  const [save, setSave] = useState<ScanSaveState>({});
  const [lastShelf, setLastShelf] = useState(defaultShelfId);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [busy, startBusy] = useTransition();
  const [saving, startSaving] = useTransition();
  const lookupSeq = useRef(0);

  const note = (text: string, href?: string) => setLog((l) => [{ id: Date.now() + Math.random(), text, href }, ...l].slice(0, 8));

  async function lookUp(isbn: string) {
    const form = new FormData();
    form.set("workspace", workspace);
    form.set("isbn", isbn);
    // Lookups can finish out of order (cache hit vs Open Library); only the latest scan may show its card.
    const seq = ++lookupSeq.current;
    const result = await lookupAction({ status: "idle" }, form);
    if (seq !== lookupSeq.current) return;
    setLookup(result);
    setSave({});
  }

  function onCode(isbn: string) {
    startBusy(async () => {
      if (!target) return lookUp(isbn);
      const result = await shelfScanAction(workspace, target.id, isbn);
      if (result.status === "moved") note(`Moved ${result.title} here.`, `/${workspace}/books/${result.copyId}`);
      else if (result.status === "already-here") note(`${result.title} is already on this shelf.`);
      else if (result.status === "error") note(result.message);
      else if (result.status === "invalid") note(`${isbn} isn't a valid ISBN.`);
      else {
        note(`${isbn} isn't in your library yet. Add it below.`);
        await lookUp(isbn);
      }
    });
  }

  function saveBook(form: FormData) {
    startSaving(async () => {
      const result = await scanSaveAction(form);
      setSave(result);
      if (result.saved) {
        setLastShelf(String(form.get("shelfId") ?? "") || undefined);
        setLookup({ status: "idle" });
        note(`Saved ${result.saved.title}.`, `/${workspace}/books/${result.saved.copyId}`);
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Scanner onCode={onCode} />

      <form action={(form) => onCode(String(form.get("isbn") ?? ""))} className="flex flex-col gap-2">
        <label htmlFor="isbn" className="text-sm font-medium">
          Or type the ISBN
        </label>
        <div className="flex gap-2">
          <input
            id="isbn"
            name="isbn"
            required
            inputMode="numeric"
            autoComplete="off"
            placeholder="978…"
            className="h-12 min-w-0 flex-1 rounded-lg border border-neutral-300 px-3"
          />
          <button disabled={busy} className="h-12 rounded-lg border border-neutral-300 px-4 font-medium disabled:opacity-60">
            {busy ? "Looking up…" : "Look up"}
          </button>
        </div>
      </form>

      <ul role="status" aria-label="Scan results" className="flex flex-col gap-1 text-sm">
        {log.map((entry, i) => (
          <li key={entry.id} className={`rounded-lg p-2 ${i === 0 ? "bg-green-50 text-green-900" : "text-neutral-600"}`}>
            {entry.text}{" "}
            {entry.href && (
              <Link href={entry.href} className="font-medium underline">
                View
              </Link>
            )}
          </li>
        ))}
      </ul>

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
          We couldn&apos;t find {lookup.isbn} in Open Library or Google Books.{" "}
          <Link href={`/${workspace}/books/new/manual?isbn=${encodeURIComponent(lookup.isbn)}`} className="font-medium underline">
            Add it by hand
          </Link>
        </p>
      )}
      {lookup.status === "found" && (
        <ConfirmCard
          key={`${lookup.edition.id}-${log.length}`}
          workspace={workspace}
          found={lookup}
          shelves={shelves}
          defaultShelfId={target?.id ?? lastShelf}
          action={saveBook}
          pending={saving}
          state={save}
        />
      )}
    </div>
  );
}
