import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/client";
import { getTenantDb } from "@/lib/db/tenant";
import { NotFoundError } from "@/lib/catalogue/copies";
import { AlreadyOnLoanError, lendCopy, returnLoan, scanLoan } from "@/lib/lending/loans";
import { borrowerMessageLink, reminderText } from "@/lib/lending/message";
import { daysOverdue, defaultDueInput, isOverdue, parseDueDate } from "@/lib/lending/overdue";
import { overdueDigests } from "@/lib/lending/reminders";
import { createWorkspaceWithOwner } from "./setup/factories";
import { randomIsbn13 } from "./setup/isbn";

async function library() {
  const { workspace, user } = await createWorkspaceWithOwner();
  const room = await prisma.room.create({ data: { workspaceId: workspace.id, name: "Study" } });
  const bookcase = await prisma.bookcase.create({ data: { workspaceId: workspace.id, roomId: room.id, name: "Oak" } });
  const shelf = await prisma.shelf.create({ data: { workspaceId: workspace.id, bookcaseId: bookcase.id, name: "Top" } });
  const isbn13 = randomIsbn13();
  const edition = await prisma.edition.create({ data: { isbn13, title: "Dune", authors: ["Frank Herbert"], source: "OPENLIBRARY" } });
  const copy = await prisma.copy.create({ data: { workspaceId: workspace.id, editionId: edition.id, shelfId: shelf.id } });
  const borrower = await prisma.borrower.create({ data: { workspaceId: workspace.id, name: "Nimal Silva", phone: "+94 77 123 4567" } });
  return { workspace, user, db: getTenantDb(workspace.id), shelf, edition, isbn13, copy, borrower };
}

const lend = (lib: Awaited<ReturnType<typeof library>>, extra: Partial<Parameters<typeof lendCopy>[2]> = {}) =>
  lendCopy(lib.db, lib.workspace.id, { copyId: lib.copy.id, borrowerId: lib.borrower.id, dueAt: null, notes: null, ...extra });

describe("overdue dates", () => {
  const now = new Date("2026-03-10T15:00:00Z");
  it("parses date inputs as UTC midnight, empty as no due date, junk as invalid", () => {
    expect(parseDueDate("2026-03-24")).toEqual(new Date("2026-03-24T00:00:00Z"));
    expect(parseDueDate("")).toBeNull();
    expect(parseDueDate("2026-02-30")).toBeUndefined();
    expect(parseDueDate("tomorrow")).toBeUndefined();
  });
  it("defaults to 14 days from today", () => {
    expect(defaultDueInput(now)).toBe("2026-03-24");
  });
  it("is overdue only from the day after the due day", () => {
    expect(isOverdue(new Date("2026-03-10T00:00:00Z"), now)).toBe(false); // due today
    expect(isOverdue(new Date("2026-03-09T00:00:00Z"), now)).toBe(true); // due yesterday
    expect(isOverdue(null, now)).toBe(false);
    expect(daysOverdue(new Date("2026-03-07T00:00:00Z"), now)).toBe(3);
    expect(daysOverdue(new Date("2026-03-12T00:00:00Z"), now)).toBe(0);
  });
});

describe("borrower message link", () => {
  const due = new Date("2026-03-09T00:00:00Z");
  it("uses WhatsApp with the phone's digits when there is a phone", () => {
    const link = borrowerMessageLink({ name: "Nimal Silva", phone: "+94 77 123-4567", email: "n@x.lk" }, "Dune", due, "Our Books")!;
    expect(link.startsWith("https://wa.me/94771234567?text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1])).toBe(reminderText({ name: "Nimal Silva", phone: null, email: null }, "Dune", due, "Our Books"));
    expect(decodeURIComponent(link)).toContain('Hi Nimal, hope you\'re enjoying "Dune"! It was due back on 9 Mar 2026.');
  });
  it("falls back to email, then to nothing", () => {
    expect(borrowerMessageLink({ name: "A", phone: null, email: "a@x.lk" }, "Dune", null, "L")).toMatch(/^mailto:a@x\.lk\?subject=/);
    expect(borrowerMessageLink({ name: "A", phone: "", email: null }, "Dune", null, "L")).toBeNull();
  });
});

describe("lending", () => {
  it("allows one open loan per copy, and lending again after a return", async () => {
    const lib = await library();
    const loan = await lend(lib);
    await expect(lend(lib)).rejects.toThrow(AlreadyOnLoanError);
    await expect(lend(lib)).rejects.toThrow(/already on loan to Nimal Silva/);

    expect(await returnLoan(lib.db, loan.id)).toEqual({ copyId: lib.copy.id, title: "Dune", shelf: "Study › Oak › Top" });
    await expect(returnLoan(lib.db, loan.id)).rejects.toThrow(NotFoundError); // already returned
    await expect(lend(lib)).resolves.toMatchObject({ copyId: lib.copy.id });
  });

  it("the database blocks a second open loan even if the app check is skipped (concurrent lends)", async () => {
    const lib = await library();
    await lend(lib);
    await expect(
      prisma.loan.create({ data: { workspaceId: lib.workspace.id, copyId: lib.copy.id, borrowerId: lib.borrower.id } }),
    ).rejects.toThrow();
  });

  it("creates a new borrower with the loan", async () => {
    const lib = await library();
    const loan = await lend(lib, { borrowerId: null, newBorrower: { name: "Kamala", phone: null, email: "k@x.lk" } });
    const b = await prisma.borrower.findUniqueOrThrow({ where: { id: loan.borrowerId } });
    expect(b).toMatchObject({ workspaceId: lib.workspace.id, name: "Kamala", email: "k@x.lk" });
  });

  it("scan to return: one loan returns, none says so, two asks which", async () => {
    const lib = await library();
    expect(await scanLoan(lib.db, "return", lib.isbn13)).toEqual({ status: "not-on-loan", title: "Dune" });
    expect(await scanLoan(lib.db, "return", "123")).toEqual({ status: "invalid" });
    expect(await scanLoan(lib.db, "return", randomIsbn13())).toEqual({ status: "unknown" });

    await lend(lib);
    expect(await scanLoan(lib.db, "return", lib.isbn13)).toEqual({
      status: "returned",
      copyId: lib.copy.id,
      title: "Dune",
      shelf: "Study › Oak › Top",
    });

    const second = await prisma.copy.create({ data: { workspaceId: lib.workspace.id, editionId: lib.edition.id } });
    await lend(lib);
    await lend(lib, { copyId: second.id });
    const r = await scanLoan(lib.db, "return", lib.isbn13);
    expect(r.status).toBe("several");
    expect(r.status === "several" && r.loans).toHaveLength(2);
  });

  it("scan to lend picks a copy that's in", async () => {
    const lib = await library();
    expect(await scanLoan(lib.db, "lend", lib.isbn13)).toEqual({ status: "lend", copyId: lib.copy.id });
    await lend(lib);
    expect(await scanLoan(lib.db, "lend", lib.isbn13)).toEqual({ status: "all-out", title: "Dune" });
  });

  it("overdue digests group by workspace and skip returned and not-yet-due loans", async () => {
    const lib = await library();
    const now = new Date();
    const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 3));
    const late = await lend(lib, { dueAt: yesterday });
    const other = await prisma.copy.create({ data: { workspaceId: lib.workspace.id, editionId: lib.edition.id, title: "Dune (signed)" } });
    await lend(lib, { copyId: other.id, dueAt: new Date(now.getTime() + 7 * 864e5) }); // not due yet

    const mine = (await overdueDigests(now)).filter((d) => d.workspace.id === lib.workspace.id);
    expect(mine).toHaveLength(1);
    expect(mine[0].owner.email).toBe(lib.user.email);
    expect(mine[0].loans).toEqual([{ title: "Dune", borrower: "Nimal Silva", dueAt: yesterday, daysOverdue: 3 }]);

    await returnLoan(lib.db, late.id);
    expect((await overdueDigests(now)).filter((d) => d.workspace.id === lib.workspace.id)).toEqual([]);
  });
});
