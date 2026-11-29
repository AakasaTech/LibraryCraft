import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/client";
import { getTenantDb } from "@/lib/db/tenant";
import { addCopy, NotFoundError } from "@/lib/catalogue/copies";
import { scanOntoShelf } from "@/lib/catalogue/shelf-scan";
import { createWorkspaceWithOwner } from "./setup/factories";
import { randomIsbn13 } from "./setup/isbn";

async function library() {
  const { workspace } = await createWorkspaceWithOwner();
  const room = await prisma.room.create({ data: { workspaceId: workspace.id, name: "Room" } });
  const bookcase = await prisma.bookcase.create({ data: { workspaceId: workspace.id, roomId: room.id, name: "Case" } });
  const [a, b] = await Promise.all(
    ["A", "B"].map((name) => prisma.shelf.create({ data: { workspaceId: workspace.id, bookcaseId: bookcase.id, name } })),
  );
  return { workspace, db: getTenantDb(workspace.id), a, b };
}

async function edition() {
  const isbn13 = randomIsbn13();
  const e = await prisma.edition.create({ data: { isbn13, title: "Scanned", authors: ["Ann"], source: "OPENLIBRARY" } });
  return { isbn13, edition: e };
}

describe("scanOntoShelf", () => {
  it("moves a copy from another shelf, then reports it is already here", async () => {
    const lib = await library();
    const { isbn13, edition: e } = await edition();
    const copy = await prisma.copy.create({ data: { workspaceId: lib.workspace.id, editionId: e.id, shelfId: lib.a.id, title: "Mine" } });

    expect(await scanOntoShelf(lib.db, lib.b.id, isbn13)).toEqual({ status: "moved", title: "Mine", copyId: copy.id });
    expect((await prisma.copy.findUnique({ where: { id: copy.id } }))!.shelfId).toBe(lib.b.id);
    expect(await scanOntoShelf(lib.db, lib.b.id, isbn13)).toMatchObject({ status: "already-here", copyId: copy.id });
  });

  it("reports unknown books and invalid codes without touching anything", async () => {
    const lib = await library();
    const { isbn13 } = await edition(); // in the catalogue, but this library owns no copy
    expect(await scanOntoShelf(lib.db, lib.a.id, isbn13)).toEqual({ status: "unknown" });
    expect(await scanOntoShelf(lib.db, lib.a.id, randomIsbn13())).toEqual({ status: "unknown" });
    expect(await scanOntoShelf(lib.db, lib.a.id, "12345")).toEqual({ status: "invalid" });
  });

  it("cannot target another library's shelf or move another library's copy", async () => {
    const mine = await library();
    const theirs = await library();
    const { isbn13, edition: e } = await edition();
    const theirCopy = await prisma.copy.create({ data: { workspaceId: theirs.workspace.id, editionId: e.id, shelfId: theirs.a.id } });

    await expect(scanOntoShelf(mine.db, theirs.b.id, isbn13)).rejects.toBeInstanceOf(NotFoundError);
    expect(await scanOntoShelf(mine.db, mine.a.id, isbn13)).toEqual({ status: "unknown" });
    expect((await prisma.copy.findUnique({ where: { id: theirCopy.id } }))!.shelfId).toBe(theirs.a.id);
  });
});

describe("addCopy overrides", () => {
  it("stores only the fields that differ from the edition", async () => {
    const lib = await library();
    const { edition: e } = await edition();
    const copy = await addCopy(lib.db, lib.workspace.id, {
      editionId: e.id,
      readStatus: "UNREAD",
      overrides: { title: "Scanned (2nd ed.)", authors: ["Ann"], publisher: null, year: 2001 },
    });
    expect(copy).toMatchObject({ title: "Scanned (2nd ed.)", authors: [], publisher: null, year: 2001, subtitle: null });
  });
});
