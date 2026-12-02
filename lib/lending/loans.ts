import "server-only";
import { prisma } from "@/lib/db/client";
import type { TenantDb } from "@/lib/db/tenant";
import { NotFoundError } from "@/lib/catalogue/copies";
import { displayBook } from "@/lib/catalogue/display";
import { parseIsbn } from "@/lib/isbn/isbn";
import { Prisma } from "@/prisma/generated/client";

export class AlreadyOnLoanError extends Error {
  constructor(borrowerName?: string) {
    super(borrowerName ? `This book is already on loan to ${borrowerName}.` : "This book is already on loan.");
    this.name = "AlreadyOnLoanError";
  }
}

export type NewBorrower = { name: string; phone: string | null; email: string | null };

/** Only the open loan, with who has it. Include this wherever a Copy is listed. */
export const openLoanInclude = {
  where: { returnedAt: null },
  select: { id: true, dueAt: true, borrower: { select: { name: true } } },
} as const;

type ShelfWithPath = { id: string; name: string; bookcase: { name: string; room: { name: string } } };
export const shelfPathInclude = { include: { bookcase: { include: { room: true } } } } as const;
export const shelfPath = (s: ShelfWithPath) => `${s.bookcase.room.name} › ${s.bookcase.name} › ${s.name}`;

/** Lends a copy. Copy and borrower ids come from the client, so both are resolved through the tenant client. */
export async function lendCopy(
  db: TenantDb,
  workspaceId: string,
  input: { copyId: string; borrowerId?: string | null; newBorrower?: NewBorrower | null; dueAt: Date | null; notes: string | null },
) {
  const copy = await db.copy.findUnique({ where: { id: input.copyId }, select: { id: true, loans: openLoanInclude } });
  if (!copy) throw new NotFoundError("Copy not found");
  if (copy.loans[0]) throw new AlreadyOnLoanError(copy.loans[0].borrower.name);
  try {
    return await db.$transaction(async (tx) => {
      let borrowerId: string;
      if (input.borrowerId) {
        const b = await tx.borrower.findUnique({ where: { id: input.borrowerId }, select: { id: true } });
        if (!b) throw new NotFoundError("Borrower not found");
        borrowerId = b.id;
      } else if (input.newBorrower) {
        borrowerId = (await tx.borrower.create({ data: { workspaceId, ...input.newBorrower } })).id;
      } else {
        throw new NotFoundError("No borrower");
      }
      return tx.loan.create({
        data: { workspaceId, copyId: copy.id, borrowerId, dueAt: input.dueAt, notes: input.notes },
      });
    });
  } catch (err) {
    // Two people lending the same copy at once: the partial unique index loan_one_open_per_copy decides.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new AlreadyOnLoanError();
    throw err;
  }
}

/** Closes an open loan and says where the book lives, so it can go straight back. */
export async function returnLoan(db: TenantDb, loanId: string, now = new Date()) {
  const { count } = await db.loan.updateMany({ where: { id: loanId, returnedAt: null }, data: { returnedAt: now } });
  if (count === 0) throw new NotFoundError("Open loan not found");
  const loan = await db.loan.findUniqueOrThrow({
    where: { id: loanId },
    include: { copy: { include: { edition: { select: { title: true, authors: true } }, shelf: shelfPathInclude } } },
  });
  return {
    copyId: loan.copyId,
    title: displayBook(loan.copy).title,
    shelf: loan.copy.shelf ? shelfPath(loan.copy.shelf) : null,
  };
}

export type LoanScanResult =
  | { status: "invalid" | "unknown" }
  | { status: "returned"; title: string; copyId: string; shelf: string | null }
  | { status: "not-on-loan" | "all-out"; title: string }
  | { status: "several"; loans: { id: string; title: string; borrower: string }[] }
  | { status: "lend"; copyId: string };

/** Scan on /loans. "return" closes the book's open loan; "lend" finds a copy that's in, for the lend form. */
export async function scanLoan(db: TenantDb, mode: "lend" | "return", code: string): Promise<LoanScanResult> {
  const isbn = parseIsbn(code);
  if (!isbn) return { status: "invalid" };
  // A book the library owns already has its Edition cached.
  const edition = await prisma.edition.findUnique({ where: { isbn13: isbn.isbn13 }, select: { id: true } });
  if (!edition) return { status: "unknown" };
  const copies = await db.copy.findMany({
    where: { editionId: edition.id },
    include: { edition: { select: { title: true, authors: true } }, loans: openLoanInclude },
    orderBy: [{ addedAt: "asc" }, { id: "asc" }],
  });
  if (copies.length === 0) return { status: "unknown" };
  const title = displayBook(copies[0]).title;

  if (mode === "lend") {
    const free = copies.find((c) => c.loans.length === 0);
    return free ? { status: "lend", copyId: free.id } : { status: "all-out", title };
  }
  const out = copies.filter((c) => c.loans.length > 0);
  if (out.length === 0) return { status: "not-on-loan", title };
  if (out.length > 1) {
    return {
      status: "several",
      loans: out.map((c) => ({ id: c.loans[0].id, title: displayBook(c).title, borrower: c.loans[0].borrower.name })),
    };
  }
  return { status: "returned", ...(await returnLoan(db, out[0].loans[0].id)) };
}
