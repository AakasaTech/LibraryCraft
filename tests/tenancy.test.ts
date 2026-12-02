import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/client";
import { getTenantDb, scopeArgs } from "@/lib/db/tenant";
import { NotFoundError } from "@/lib/catalogue/copies";
import { lendCopy, returnLoan } from "@/lib/lending/loans";
import { createUser, createWorkspaceWithOwner } from "./setup/factories";

describe("getTenantDb isolation", () => {
  it("workspace A cannot read or change workspace B's members or subscription", async () => {
    const a = await createWorkspaceWithOwner();
    const b = await createWorkspaceWithOwner();
    await prisma.subscription.create({
      data: { workspaceId: b.workspace.id, stripeCustomerId: `cus_${b.workspace.id}`, status: "ACTIVE" },
    });
    const dbA = getTenantDb(a.workspace.id);

    // Reads
    expect(await dbA.workspaceMember.findUnique({ where: { id: b.member.id } })).toBeNull();
    expect(await dbA.workspaceMember.findFirst({ where: { userId: b.user.id } })).toBeNull();
    expect((await dbA.workspaceMember.findMany()).map((m) => m.id)).toEqual([a.member.id]);
    expect(await dbA.workspaceMember.count()).toBe(1);
    expect(await dbA.subscription.findUnique({ where: { workspaceId: b.workspace.id } })).toBeNull();
    expect(await dbA.subscription.findMany()).toEqual([]);

    // Writes
    expect((await dbA.workspaceMember.updateMany({ data: { role: "VIEWER" } })).count).toBe(1);
    await expect(
      dbA.workspaceMember.update({ where: { id: b.member.id }, data: { role: "VIEWER" } }),
    ).rejects.toThrow();
    await expect(dbA.workspaceMember.delete({ where: { id: b.member.id } })).rejects.toThrow();
    expect((await dbA.subscription.deleteMany()).count).toBe(0);

    const stillB = await prisma.workspaceMember.findUniqueOrThrow({ where: { id: b.member.id } });
    expect(stillB.role).toBe("OWNER");
    expect(await prisma.subscription.count({ where: { workspaceId: b.workspace.id } })).toBe(1);
  });

  it("forces workspaceId on create, even if the caller passes another workspace", async () => {
    const a = await createWorkspaceWithOwner();
    const b = await createWorkspaceWithOwner();
    const newcomer = await createUser();
    const created = await getTenantDb(a.workspace.id).workspaceMember.create({
      data: { workspaceId: b.workspace.id, userId: newcomer.id, role: "EDITOR" },
    });
    expect(created.workspaceId).toBe(a.workspace.id);
  });

  it("refuses global models", async () => {
    const a = await createWorkspaceWithOwner();
    await expect(getTenantDb(a.workspace.id).user.findMany()).rejects.toThrow(/not a tenant model/);
    await expect(getTenantDb(a.workspace.id).workspace.findMany()).rejects.toThrow(/not a tenant model/);
  });

  it("scopeArgs covers createMany and upsert, and rejects unknown operations", () => {
    expect(scopeArgs("createMany", { data: [{ x: 1 }, { x: 2 }] }, "w")).toEqual({
      data: [
        { x: 1, workspaceId: "w" },
        { x: 2, workspaceId: "w" },
      ],
    });
    expect(scopeArgs("upsert", { where: { id: "1" }, create: { x: 1 }, update: { x: 2 } }, "w")).toEqual({
      where: { id: "1", workspaceId: "w" },
      create: { x: 1, workspaceId: "w" },
      update: { x: 2 },
    });
    expect(() => scopeArgs("$queryRaw", {}, "w")).toThrow();
  });
});

describe("catalogue models are workspace-scoped", () => {
  async function seedCatalogue(workspaceId: string) {
    const room = await prisma.room.create({ data: { workspaceId, name: "Living room" } });
    const bookcase = await prisma.bookcase.create({ data: { workspaceId, roomId: room.id, name: "Tall case" } });
    const shelf = await prisma.shelf.create({ data: { workspaceId, bookcaseId: bookcase.id, name: "Shelf 1" } });
    const edition = await prisma.edition.create({ data: { title: "Shared", authors: [], source: "MANUAL" } });
    const copy = await prisma.copy.create({ data: { workspaceId, editionId: edition.id, shelfId: shelf.id } });
    const tag = await prisma.tag.create({ data: { workspaceId, name: "Signed" } });
    await prisma.copyTag.create({ data: { workspaceId, copyId: copy.id, tagId: tag.id } });
    return { room, bookcase, shelf, edition, copy, tag };
  }

  it("A sees none of B's rooms, bookcases, shelves, copies, tags or copy-tags", async () => {
    const a = await createWorkspaceWithOwner();
    const b = await createWorkspaceWithOwner();
    const bData = await seedCatalogue(b.workspace.id);
    const dbA = getTenantDb(a.workspace.id);

    expect(await dbA.room.findMany()).toEqual([]);
    expect(await dbA.bookcase.findMany()).toEqual([]);
    expect(await dbA.shelf.findUnique({ where: { id: bData.shelf.id } })).toBeNull();
    expect(await dbA.copy.findUnique({ where: { id: bData.copy.id } })).toBeNull();
    expect(await dbA.copy.count()).toBe(0);
    expect(await dbA.tag.findMany()).toEqual([]);
    expect(await dbA.copyTag.findMany()).toEqual([]);
    expect((await dbA.copy.updateMany({ data: { notes: "pwned" } })).count).toBe(0);
    expect((await dbA.room.deleteMany()).count).toBe(0);
    await expect(dbA.copy.delete({ where: { id: bData.copy.id } })).rejects.toThrow();

    // Search through a relation filter stays scoped too.
    expect(await dbA.copy.findMany({ where: { edition: { title: "Shared" } } })).toEqual([]);
    expect(await prisma.copy.count({ where: { workspaceId: b.workspace.id } })).toBe(1);
  });

  it("A cannot resolve B's shelf as a parent, so it cannot file a copy there", async () => {
    const a = await createWorkspaceWithOwner();
    const b = await createWorkspaceWithOwner();
    const bData = await seedCatalogue(b.workspace.id);
    // Actions load parent IDs through the tenant client before using them; a foreign shelf is invisible.
    expect(await getTenantDb(a.workspace.id).shelf.findUnique({ where: { id: bData.shelf.id } })).toBeNull();
  });
});

describe("lending models are workspace-scoped", () => {
  it("A sees and changes none of B's borrowers or loans, and can't lend B's copy or to B's borrower", async () => {
    const a = await createWorkspaceWithOwner();
    const b = await createWorkspaceWithOwner();
    const edition = await prisma.edition.create({ data: { title: "Shared", authors: [], source: "MANUAL" } });
    const bCopy = await prisma.copy.create({ data: { workspaceId: b.workspace.id, editionId: edition.id } });
    const aCopy = await prisma.copy.create({ data: { workspaceId: a.workspace.id, editionId: edition.id } });
    const bBorrower = await prisma.borrower.create({ data: { workspaceId: b.workspace.id, name: "B's friend" } });
    const bLoan = await prisma.loan.create({ data: { workspaceId: b.workspace.id, copyId: bCopy.id, borrowerId: bBorrower.id } });
    const dbA = getTenantDb(a.workspace.id);

    expect(await dbA.borrower.findMany()).toEqual([]);
    expect(await dbA.borrower.findUnique({ where: { id: bBorrower.id } })).toBeNull();
    expect(await dbA.loan.findUnique({ where: { id: bLoan.id } })).toBeNull();
    expect(await dbA.loan.count()).toBe(0);
    expect((await dbA.loan.updateMany({ data: { returnedAt: new Date() } })).count).toBe(0);
    expect((await dbA.borrower.updateMany({ data: { name: "pwned" } })).count).toBe(0);
    await expect(dbA.borrower.update({ where: { id: bBorrower.id }, data: { name: "pwned" } })).rejects.toThrow();

    const base = { borrowerId: null, dueAt: null, notes: null };
    await expect(lendCopy(dbA, a.workspace.id, { ...base, copyId: bCopy.id, newBorrower: { name: "X", phone: null, email: null } })).rejects.toThrow(
      NotFoundError,
    );
    await expect(lendCopy(dbA, a.workspace.id, { ...base, copyId: aCopy.id, borrowerId: bBorrower.id })).rejects.toThrow(NotFoundError);
    await expect(returnLoan(dbA, bLoan.id)).rejects.toThrow(NotFoundError);

    expect(await prisma.loan.findUniqueOrThrow({ where: { id: bLoan.id } })).toMatchObject({ returnedAt: null });
    expect(await prisma.borrower.findUniqueOrThrow({ where: { id: bBorrower.id } })).toMatchObject({ name: "B's friend" });
    expect(await prisma.loan.count({ where: { copyId: aCopy.id } })).toBe(0);
  });
});

describe("billing models are workspace-scoped", () => {
  it("A sees and changes none of B's invites or usage events", async () => {
    const a = await createWorkspaceWithOwner();
    const b = await createWorkspaceWithOwner();
    const invite = await prisma.invite.create({
      data: { workspaceId: b.workspace.id, email: "x@y.test", token: `h-${b.workspace.id}`, expiresAt: new Date(Date.now() + 864e5) },
    });
    const usage = await prisma.usageEvent.create({ data: { workspaceId: b.workspace.id, kind: "COVER_SCAN" } });
    const dbA = getTenantDb(a.workspace.id);

    expect(await dbA.invite.findMany()).toEqual([]);
    expect(await dbA.invite.findUnique({ where: { id: invite.id } })).toBeNull();
    expect(await dbA.usageEvent.count()).toBe(0);
    expect(await dbA.usageEvent.findUnique({ where: { id: usage.id } })).toBeNull();
    expect((await dbA.invite.deleteMany()).count).toBe(0);
    expect((await dbA.usageEvent.deleteMany()).count).toBe(0);
    await expect(dbA.invite.delete({ where: { id: invite.id } })).rejects.toThrow();
    expect(await prisma.invite.count({ where: { workspaceId: b.workspace.id } })).toBe(1);
    expect(await prisma.usageEvent.count({ where: { workspaceId: b.workspace.id } })).toBe(1);
  });

  it("the Stripe event log is global, so it can't be read through a tenant client", async () => {
    const a = await createWorkspaceWithOwner();
    await expect(getTenantDb(a.workspace.id).stripeEvent.findMany()).rejects.toThrow(/not a tenant model/);
  });
});
