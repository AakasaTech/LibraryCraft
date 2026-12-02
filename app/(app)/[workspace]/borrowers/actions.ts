"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/auth/guards";
import { borrowerFields } from "@/lib/lending/borrower-schema";
import { logger } from "@/lib/log";
import { Prisma } from "@/prisma/generated/client";

const createSchema = borrowerFields.extend({ workspace: z.string().min(1) });
const updateSchema = createSchema.extend({ borrowerId: z.string().min(1) });

const errorCode = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" ? "member-code" : "failed";

export async function createBorrowerAction(formData: FormData) {
  const slug = String(formData.get("workspace") ?? "");
  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/${slug}/borrowers?error=invalid`);
  const { workspace, ...data } = parsed.data;
  const { db, workspace: ws } = await requireMember(workspace, "EDITOR");
  let id: string;
  try {
    id = (await db.borrower.create({ data: { workspaceId: ws.id, ...data } })).id;
  } catch (err) {
    if (errorCode(err) === "failed") logger.error("borrower create failed", err);
    redirect(`/${ws.slug}/borrowers?error=${errorCode(err)}`);
  }
  revalidatePath(`/${ws.slug}/borrowers`);
  redirect(`/${ws.slug}/borrowers/${id}?saved=1`);
}

export async function updateBorrowerAction(formData: FormData) {
  const slug = String(formData.get("workspace") ?? "");
  const borrowerId = String(formData.get("borrowerId") ?? "");
  const parsed = updateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/${slug}/borrowers/${borrowerId}?error=invalid`);
  const { workspace, borrowerId: id, ...data } = parsed.data;
  const { db, workspace: ws } = await requireMember(workspace, "EDITOR");
  try {
    await db.borrower.update({ where: { id }, data });
  } catch (err) {
    if (errorCode(err) === "failed") logger.error("borrower update failed", err);
    redirect(`/${ws.slug}/borrowers/${id}?error=${errorCode(err)}`);
  }
  revalidatePath(`/${ws.slug}/borrowers`);
  redirect(`/${ws.slug}/borrowers/${id}?saved=1`);
}
