import "server-only";
import { prisma } from "@/lib/db/client";
import type { TenantDb } from "@/lib/db/tenant";
import { resolveShelfId } from "@/lib/catalogue/copies";
import { displayBook } from "@/lib/catalogue/display";
import { parseIsbn } from "@/lib/isbn/isbn";

export type ShelfScanResult =
  | { status: "moved" | "already-here"; title: string; copyId: string }
  | { status: "unknown" | "invalid" };

/**
 * "Scan onto this shelf": moves a copy of the scanned book that is somewhere else onto the shelf.
 * Books the library doesn't own come back as "unknown" so the caller can offer the add flow.
 */
export async function scanOntoShelf(db: TenantDb, shelfId: string, code: string): Promise<ShelfScanResult> {
  const targetId = (await resolveShelfId(db, shelfId))!; // throws NotFoundError for foreign/missing shelves
  const isbn = parseIsbn(code);
  if (!isbn) return { status: "invalid" };
  // Only the cache matters: a book the library owns already has its Edition stored.
  const edition = await prisma.edition.findUnique({ where: { isbn13: isbn.isbn13 }, select: { id: true } });
  if (!edition) return { status: "unknown" };
  const copies = await db.copy.findMany({
    where: { editionId: edition.id },
    include: { edition: { select: { title: true, authors: true } } },
    orderBy: [{ addedAt: "asc" }, { id: "asc" }],
  });
  if (copies.length === 0) return { status: "unknown" };
  const copy = copies.find((c) => c.shelfId !== targetId);
  if (!copy) return { status: "already-here", title: displayBook(copies[0]).title, copyId: copies[0].id };
  await db.copy.update({ where: { id: copy.id }, data: { shelfId: targetId } });
  return { status: "moved", title: displayBook(copy).title, copyId: copy.id };
}
