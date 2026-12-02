"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/auth/guards";
import { NotFoundError } from "@/lib/catalogue/copies";
import { borrowerFields } from "@/lib/lending/borrower-schema";
import { AlreadyOnLoanError, lendCopy, returnLoan, scanLoan, type LoanScanResult } from "@/lib/lending/loans";
import { parseDueDate } from "@/lib/lending/overdue";
import { logger } from "@/lib/log";

const workspace = z.string().min(1);

const lendSchema = z.object({
  workspace,
  copyId: z.string().min(1),
  borrowerId: z.string().min(1), // an existing borrower's id, or "new"
  "new-name": z.string().optional(),
  "new-phone": z.string().optional(),
  "new-email": z.string().optional(),
  dueAt: z.string().max(10).default(""),
  notes: z
    .string()
    .trim()
    .max(2000)
    .transform((v) => v || null)
    .optional(),
});

export async function lendAction(formData: FormData) {
  const slug = String(formData.get("workspace") ?? "");
  const copyId = String(formData.get("copyId") ?? "");
  const fail = (code: string): never => redirect(`/${slug}/books/${copyId}?loanError=${code}#lend`);

  const parsed = lendSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) fail("invalid");
  const input = parsed.data!;
  const dueAt = parseDueDate(input.dueAt);
  if (dueAt === undefined) fail("due");
  let newBorrower = null;
  if (input.borrowerId === "new") {
    const b = borrowerFields
      .pick({ name: true, phone: true, email: true })
      .safeParse({ name: input["new-name"] ?? "", phone: input["new-phone"], email: input["new-email"] });
    if (!b.success) fail("borrower");
    newBorrower = { name: b.data!.name, phone: b.data!.phone ?? null, email: b.data!.email ?? null };
  }

  const { db, workspace: ws } = await requireMember(input.workspace, "EDITOR");
  try {
    await lendCopy(db, ws.id, {
      copyId: input.copyId,
      borrowerId: newBorrower ? null : input.borrowerId,
      newBorrower,
      dueAt: dueAt ?? null,
      notes: input.notes ?? null,
    });
  } catch (err) {
    if (err instanceof AlreadyOnLoanError) fail("on-loan");
    if (err instanceof NotFoundError) fail("not-found");
    logger.error("lend failed", err);
    fail("failed");
  }
  revalidatePath(`/${ws.slug}`, "layout");
  redirect(`/${ws.slug}/books/${input.copyId}?lent=1`);
}

const returnSchema = z.object({ workspace, loanId: z.string().min(1), from: z.enum(["loans", "book"]).default("loans") });

export async function returnAction(formData: FormData) {
  const input = returnSchema.parse(Object.fromEntries(formData));
  const { db, workspace: ws } = await requireMember(input.workspace, "EDITOR");
  let copyId: string | null = null;
  try {
    copyId = (await returnLoan(db, input.loanId)).copyId;
  } catch (err) {
    // Already returned (double tap, or someone else did it): nothing to do.
    if (!(err instanceof NotFoundError)) throw err;
  }
  revalidatePath(`/${ws.slug}`, "layout");
  if (input.from === "book" && copyId) redirect(`/${ws.slug}/books/${copyId}?returned=${input.loanId}`);
  redirect(`/${ws.slug}/loans?returned=${input.loanId}`);
}

export async function scanLoanAction(
  slug: string,
  mode: "lend" | "return",
  code: string,
): Promise<LoanScanResult | { status: "error"; message: string }> {
  const input = z
    .object({ slug: workspace, mode: z.enum(["lend", "return"]), code: z.string().max(40) })
    .parse({ slug, mode, code });
  const { db, workspace: ws } = await requireMember(input.slug, "EDITOR");
  try {
    const result = await scanLoan(db, input.mode, input.code);
    if (result.status === "returned") revalidatePath(`/${ws.slug}`, "layout");
    return result;
  } catch (err) {
    logger.error("loan scan failed", err);
    return { status: "error", message: "Something went wrong. Please try again." };
  }
}
