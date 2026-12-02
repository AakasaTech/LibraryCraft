import { expect, test } from "@playwright/test";
import { randomIsbn13 } from "../tests/setup/isbn";
import { createWorkspaceFor, prisma, signInAsNewUser } from "./helpers";

test.afterAll(() => prisma.$disconnect());

async function libraryWithBook(userId: string) {
  const ws = await createWorkspaceFor(userId);
  const room = await prisma.room.create({ data: { workspaceId: ws.id, name: "Study" } });
  const bookcase = await prisma.bookcase.create({ data: { workspaceId: ws.id, roomId: room.id, name: "Oak" } });
  const shelf = await prisma.shelf.create({ data: { workspaceId: ws.id, bookcaseId: bookcase.id, name: "Top" } });
  const isbn = randomIsbn13();
  const title = `Lent Book ${isbn.slice(-6)}`;
  const edition = await prisma.edition.create({ data: { isbn13: isbn, title, authors: ["Ann Author"], source: "OPENLIBRARY" } });
  const copy = await prisma.copy.create({ data: { workspaceId: ws.id, editionId: edition.id, shelfId: shelf.id } });
  return { slug: ws.slug, shelf, copy, isbn, title };
}

const daysAgo = (n: number) => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - n));
};

test("lend a book to a new borrower → it becomes overdue → return it to its shelf", async ({ page, context }) => {
  const user = await signInAsNewUser(context);
  const { slug, shelf, copy, isbn, title } = await libraryWithBook(user.id);

  // Lend from the book page, adding the borrower on the way
  await page.goto(`/${slug}/books/${copy.id}`);
  await page.getByText("Lend this book").click();
  const form = page.getByRole("form", { name: "Lend book" });
  await expect(form.getByLabel("Borrower")).toHaveValue("new");
  await form.getByLabel("Name").fill("Nimal Perera");
  await form.getByLabel(/Phone/).fill("+94 77 123 4567");
  await form.getByRole("button", { name: "Lend" }).click();
  await expect(page.getByText("Lent to Nimal Perera.")).toBeVisible();
  await expect(page.getByLabel("On loan")).toContainText("On loan to Nimal Perera");

  // Marked everywhere it appears
  await page.goto(`/${slug}/books?view=list`);
  await expect(page.getByRole("link", { name: new RegExp(title) })).toContainText("On loan");
  await page.goto(`/${slug}/shelves/${shelf.id}`);
  await expect(page.getByRole("link", { name: new RegExp(title) })).toContainText("On loan to Nimal Perera");

  // On the loans page, not overdue yet
  await page.goto(`/${slug}/loans`);
  const onLoan = page.getByRole("list", { name: "On loan" });
  await expect(onLoan).toContainText(title);
  await expect(onLoan).not.toContainText("Overdue");

  // Time travel: the loan was due five days ago
  await prisma.loan.updateMany({ where: { copyId: copy.id }, data: { lentAt: daysAgo(19), dueAt: daysAgo(5) } });
  await page.reload();
  await expect(onLoan).toContainText("Overdue by 5 days");
  await expect(page.getByRole("heading", { name: /On loan/ })).toContainText("1 overdue");
  // Messaging borrowers is a Pro feature: Free sees why, Pro gets the WhatsApp link.
  await expect(onLoan).toContainText("Messaging borrowers is part of Pro.");
  await expect(onLoan.getByRole("link", { name: "Message Nimal" })).toHaveCount(0);
  await prisma.workspace.updateMany({ where: { slug }, data: { planId: "pro" } });
  await page.reload();
  await expect(onLoan.getByRole("link", { name: "Message Nimal" })).toHaveAttribute("href", /^https:\/\/wa\.me\/94771234567\?text=/);

  // Return: the app says where it goes back
  await onLoan.getByRole("button", { name: `Returned: ${title}` }).click();
  await expect(page.getByText(`Returned ${title}. Put it back on: Study › Oak › Top.`)).toBeVisible();
  await expect(page.getByText("Nothing is on loan.")).toBeVisible();

  // Lend again (existing borrower), then return by typing the ISBN into scan-to-return
  await page.goto(`/${slug}/books/${copy.id}`);
  await page.getByText("Lend this book").click();
  await form.getByLabel("Borrower").selectOption({ label: "Nimal Perera" });
  await form.getByRole("button", { name: "Lend" }).click();
  await expect(page.getByText("Lent to Nimal Perera.")).toBeVisible();
  await page.goto(`/${slug}/loans`);
  await page.getByPlaceholder("Or type the ISBN").fill(isbn);
  await page.getByRole("button", { name: "Return", exact: true }).click();
  await expect(page.getByRole("status", { name: "Scan results" })).toContainText(`Returned ${title}. Put it back on: Study › Oak › Top.`);

  // History on the borrower's page
  await page.goto(`/${slug}/borrowers`);
  await page.getByRole("link", { name: /Nimal Perera/ }).click();
  await expect(page.getByRole("heading", { name: "Loan history" })).toBeVisible();
  await expect(page.getByRole("link", { name: title })).toHaveCount(2);
});
