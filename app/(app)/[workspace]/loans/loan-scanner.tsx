"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Scanner } from "@/components/scan/scanner";
import { returnAction, scanLoanAction } from "./actions";

type Mode = "return" | "lend";
type Note = { id: number; text: string; href?: string; tone?: "ok" | "warn" };
type Several = { id: string; title: string; borrower: string }[];

/** Scan (camera, USB scanner or typed ISBN) to return a book, or to start lending one. */
export function LoanScanner({ slug }: { slug: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("return");
  const [notes, setNotes] = useState<Note[]>([]);
  const [several, setSeveral] = useState<Several>([]);
  const [busy, start] = useTransition();
  const note = (text: string, tone: Note["tone"] = "ok", href?: string) =>
    setNotes((n) => [{ id: Date.now() + Math.random(), text, tone, href }, ...n].slice(0, 6));

  function onCode(isbn: string) {
    start(async () => {
      setSeveral([]);
      const r = await scanLoanAction(slug, mode, isbn);
      switch (r.status) {
        case "returned":
          note(r.shelf ? `Returned ${r.title}. Put it back on: ${r.shelf}.` : `Returned ${r.title}. It has no home shelf yet.`, "ok", `/${slug}/books/${r.copyId}`);
          break;
        case "lend":
          router.push(`/${slug}/books/${r.copyId}?lend=1#lend`);
          break;
        case "several":
          note("More than one copy of that book is out. Which one came back?", "warn");
          setSeveral(r.loans);
          break;
        case "not-on-loan":
          note(`${r.title} isn't on loan.`, "warn");
          break;
        case "all-out":
          note(`Every copy of ${r.title} is already on loan.`, "warn");
          break;
        case "unknown":
          note(`${isbn} isn't in your library.`, "warn");
          break;
        case "invalid":
          note(`${isbn} isn't a valid ISBN.`, "warn");
          break;
        case "error":
          note(r.message, "warn");
      }
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-4">
      <div role="group" aria-label="Scan to" className="grid grid-cols-2 gap-2">
        {(["return", "lend"] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
            className={`h-11 rounded-lg border font-medium ${mode === m ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300"}`}
          >
            {m === "return" ? "Scan to return" : "Scan to lend"}
          </button>
        ))}
      </div>
      <Scanner onCode={onCode} />
      <form action={(form) => onCode(String(form.get("isbn") ?? ""))} className="flex gap-2">
        <label htmlFor="loan-isbn" className="sr-only">
          ISBN
        </label>
        <input
          id="loan-isbn"
          name="isbn"
          required
          inputMode="numeric"
          autoComplete="off"
          placeholder="Or type the ISBN"
          className="h-12 min-w-0 flex-1 rounded-lg border border-neutral-300 px-3"
        />
        <button disabled={busy} className="h-12 rounded-lg border border-neutral-300 px-4 font-medium disabled:opacity-60">
          {busy ? "…" : mode === "return" ? "Return" : "Lend"}
        </button>
      </form>
      <ul role="status" aria-label="Scan results" className="flex flex-col gap-1 text-sm">
        {notes.map((n, i) => (
          <li
            key={n.id}
            className={`rounded-lg p-2 ${i > 0 ? "text-neutral-600" : n.tone === "warn" ? "bg-amber-50 text-amber-900" : "bg-green-50 text-green-900"}`}
          >
            {n.text}{" "}
            {n.href && (
              <Link href={n.href} className="font-medium underline">
                View
              </Link>
            )}
          </li>
        ))}
      </ul>
      {several.length > 0 && (
        <ul className="flex flex-col gap-2">
          {several.map((l) => (
            <li key={l.id}>
              <form action={returnAction}>
                <input type="hidden" name="workspace" value={slug} />
                <input type="hidden" name="loanId" value={l.id} />
                <button className="min-h-11 w-full rounded-lg border border-neutral-300 px-3 text-left text-sm">
                  {l.title}, with <strong>{l.borrower}</strong>: returned
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
