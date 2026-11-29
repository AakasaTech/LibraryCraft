import { expect, test, type Page } from "@playwright/test";
import { randomIsbn13 } from "../tests/setup/isbn";
import { createWorkspaceFor, prisma, signInAsNewUser } from "./helpers";

test.afterAll(() => prisma.$disconnect());

// Cached Editions stand in for Open Library, so no real catalogue is called.
async function cachedEdition(title: string) {
  const isbn = randomIsbn13();
  const edition = await prisma.edition.create({
    data: { isbn13: isbn, title, authors: ["Grace Hopper"], authorsText: "grace hopper", source: "OPENLIBRARY" },
  });
  return { isbn, edition };
}

async function shelves(workspaceId: string, names: string[]) {
  const room = await prisma.room.create({ data: { workspaceId, name: "Den" } });
  const bookcase = await prisma.bookcase.create({ data: { workspaceId, roomId: room.id, name: "Case" } });
  return Promise.all(
    names.map((name, position) => prisma.shelf.create({ data: { workspaceId, bookcaseId: bookcase.id, name, position } })),
  );
}

/** A USB barcode scanner: digits typed a few ms apart, then Enter, with focus outside any field. */
async function wedgeScan(page: Page, isbn: string) {
  await page.getByRole("heading", { level: 1 }).click();
  await page.keyboard.type(isbn, { delay: 5 });
  await page.keyboard.press("Enter");
}

test("scan page: type an ISBN, fix the title, save, and the next book gets the same shelf", async ({ page, context }) => {
  const user = await signInAsNewUser(context);
  const ws = await createWorkspaceFor(user.id);
  await shelves(ws.id, ["Top", "Bottom"]);
  const first = await cachedEdition(`Compilers ${Math.random().toString(36).slice(2, 7)}`);
  const second = await cachedEdition(`Cobol ${Math.random().toString(36).slice(2, 7)}`);

  await page.goto(`/${ws.slug}/scan`);
  await expect(page.getByRole("button", { name: "Start camera" })).toBeVisible();
  await page.getByLabel("Or type the ISBN").fill(first.isbn);
  await page.getByRole("button", { name: "Look up" }).click();

  const card = page.getByRole("form", { name: "Confirm book" });
  await expect(card.getByRole("heading", { name: first.edition.title })).toBeVisible();
  await card.getByText("Edit details").click();
  await card.getByLabel("Title", { exact: true }).fill(`${first.edition.title} (signed)`);
  await card.getByLabel("Shelf").selectOption({ label: "Den › Case › Bottom" });
  await card.getByRole("button", { name: "Save book" }).click();

  await expect(page.getByText(`Saved ${first.edition.title} (signed).`)).toBeVisible();
  await expect(card).toHaveCount(0); // ready for the next book, still on /scan
  await expect(page).toHaveURL(new RegExp(`/${ws.slug}/scan$`));

  // A USB scanner on the same page; the last shelf is pre-selected.
  await wedgeScan(page, second.isbn);
  await expect(card.getByRole("heading", { name: second.edition.title })).toBeVisible();
  await expect(card.getByLabel("Shelf")).toHaveValue((await prisma.shelf.findFirstOrThrow({ where: { workspaceId: ws.id, name: "Bottom" } })).id);

  // The edit is stored on this copy only: the shared Edition keeps its title.
  await page.goto(`/${ws.slug}/books?q=signed&view=list`);
  await expect(page.getByRole("link", { name: new RegExp(`${first.edition.title} \\(signed\\)`) })).toBeVisible();
  expect((await prisma.edition.findUniqueOrThrow({ where: { id: first.edition.id } })).title).toBe(first.edition.title);
});

test("scan onto this shelf moves books the library owns", async ({ page, context }) => {
  const user = await signInAsNewUser(context);
  const ws = await createWorkspaceFor(user.id);
  const [from, to] = await shelves(ws.id, ["From", "To"]);
  const { isbn, edition } = await cachedEdition(`Mover ${Math.random().toString(36).slice(2, 7)}`);
  const copy = await prisma.copy.create({ data: { workspaceId: ws.id, editionId: edition.id, shelfId: from.id } });

  await page.goto(`/${ws.slug}/shelves/${to.id}`);
  await page.getByRole("link", { name: "Scan onto this shelf" }).click();
  await expect(page.getByRole("heading", { name: "Scan onto shelf" })).toBeVisible();

  await wedgeScan(page, isbn);
  await expect(page.getByText(`Moved ${edition.title} here.`)).toBeVisible();
  expect((await prisma.copy.findUniqueOrThrow({ where: { id: copy.id } })).shelfId).toBe(to.id);

  // An unknown book goes to the add card with this shelf chosen.
  const fresh = await cachedEdition(`Newcomer ${Math.random().toString(36).slice(2, 7)}`);
  await page.getByLabel("Or type the ISBN").fill(fresh.isbn);
  await page.getByRole("button", { name: "Look up" }).click();
  const card = page.getByRole("form", { name: "Confirm book" });
  await expect(card.getByRole("heading", { name: fresh.edition.title })).toBeVisible();
  await expect(card.getByLabel("Shelf")).toHaveValue(to.id);
});

test("the app is installable: manifest, icons and service worker are served", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ name: "LibraryCraft", display: "standalone", start_url: "/" });
  for (const icon of manifest.icons as { src: string }[]) {
    const res = await request.get(icon.src);
    expect(res.status(), icon.src).toBe(200);
    expect(res.headers()["content-type"]).toContain("image/png");
  }
  const sw = await request.get("/sw.js");
  expect(sw.status()).toBe(200);
  expect(sw.headers()["cache-control"]).toContain("no-cache");
  expect((await request.get("/offline")).status()).toBe(200);
});
