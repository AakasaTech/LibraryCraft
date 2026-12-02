import Link from "next/link";
import { requireMember } from "@/lib/auth/guards";
import { BORROWER_ERRORS, BorrowerFields } from "@/components/loans/borrower-fields";
import { createBorrowerAction } from "./actions";

export default async function BorrowersPage({ params, searchParams }: PageProps<"/[workspace]/borrowers">) {
  const { workspace: slug } = await params;
  const { error } = await searchParams;
  const { db, member } = await requireMember(slug);
  const borrowers = await db.borrower.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    include: { _count: { select: { loans: { where: { returnedAt: null } } } } },
  });

  return (
    <section className="flex flex-col gap-4">
      <div>
        <p className="text-sm">
          <Link href={`/${slug}/loans`} className="underline">
            Loans
          </Link>
        </p>
        <h1 className="text-2xl font-semibold">Borrowers</h1>
      </div>
      {typeof error === "string" && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {BORROWER_ERRORS[error] ?? BORROWER_ERRORS.failed}
        </p>
      )}
      {borrowers.length === 0 ? (
        <p className="text-neutral-600">No borrowers yet. Add one below, or when you lend a book.</p>
      ) : (
        <ul className="divide-y divide-neutral-200">
          {borrowers.map((b) => (
            <li key={b.id}>
              <Link href={`/${slug}/borrowers/${b.id}`} className="flex min-h-14 items-center justify-between gap-3 py-2">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{b.name}</span>
                  <span className="truncate text-sm text-neutral-600">{[b.phone, b.email].filter(Boolean).join(" · ")}</span>
                </span>
                {b._count.loans > 0 && (
                  <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                    {b._count.loans} on loan
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {member.role !== "VIEWER" && (
        <details className="rounded-xl border border-neutral-200 p-4">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium">Add borrower</summary>
          <form action={createBorrowerAction} className="mt-2 flex flex-col gap-3">
            <input type="hidden" name="workspace" value={slug} />
            <BorrowerFields full />
            <button className="h-12 rounded-lg bg-neutral-900 font-medium text-white">Add borrower</button>
          </form>
        </details>
      )}
    </section>
  );
}
