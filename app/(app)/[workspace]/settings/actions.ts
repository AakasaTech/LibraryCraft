"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMember } from "@/lib/auth/guards";
import { PlanLimitError } from "@/lib/billing/limits";
import { sendEmail } from "@/lib/email/resend";
import { InviteEmail } from "@/lib/email/templates/invite";
import { env } from "@/lib/env";
import { logger } from "@/lib/log";
import { createInvite, InviteError } from "@/lib/members/invites";
import { canChangeRole, canRemove } from "@/lib/members/rules";
import { RULES, rateLimit } from "@/lib/rate-limit";

const role = z.enum(["ADMIN", "EDITOR", "VIEWER"]);
const slugOf = (f: FormData) => String(f.get("workspace") ?? "");
const done = (slug: string, query: string): never => redirect(`/${slug}/settings?${query}#members`);

export async function inviteAction(formData: FormData) {
  const parsed = z.object({ workspace: z.string().min(1), email: z.email().max(200), role }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) done(slugOf(formData), "m=invalid");
  const input = parsed.data!;
  const { db, workspace, user, member } = await requireMember(input.workspace, "ADMIN");
  if (!(await rateLimit(RULES.invites, workspace.id)).ok) done(workspace.slug, "m=rate");
  let token: string;
  try {
    token = await createInvite(db, workspace.id, member.role, input);
  } catch (err) {
    if (err instanceof PlanLimitError) done(workspace.slug, "m=limit");
    if (err instanceof InviteError) done(workspace.slug, `m=${err.code}`);
    logger.error("invite failed", err);
    return done(workspace.slug, "m=failed");
  }
  try {
    await sendEmail({
      to: input.email,
      subject: `You're invited to ${workspace.name} on LibraryCraft`,
      react: InviteEmail({
        libraryName: workspace.name,
        inviter: user.name || user.email,
        role: input.role.toLowerCase(),
        url: `${env.NEXT_PUBLIC_APP_URL}/invite/${token}`,
      }),
    });
  } catch (err) {
    logger.error("invite email failed", err);
    await db.invite.deleteMany({ where: { email: input.email.toLowerCase(), acceptedAt: null } });
    done(workspace.slug, "m=email-failed");
  }
  revalidatePath(`/${workspace.slug}/settings`);
  done(workspace.slug, "m=invited");
}

export async function revokeInviteAction(formData: FormData) {
  const { db, workspace } = await requireMember(slugOf(formData), "ADMIN");
  await db.invite.deleteMany({ where: { id: String(formData.get("inviteId") ?? ""), acceptedAt: null } });
  revalidatePath(`/${workspace.slug}/settings`);
  done(workspace.slug, "m=revoked");
}

export async function changeRoleAction(formData: FormData) {
  const parsed = z.object({ workspace: z.string().min(1), memberId: z.string().min(1), role }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) done(slugOf(formData), "m=invalid");
  const input = parsed.data!;
  const { db, workspace, member } = await requireMember(input.workspace, "ADMIN");
  const target = await db.workspaceMember.findUnique({ where: { id: input.memberId } });
  if (!target || !canChangeRole(member, target, input.role)) done(workspace.slug, "m=not-allowed");
  await db.workspaceMember.update({ where: { id: input.memberId }, data: { role: input.role } });
  revalidatePath(`/${workspace.slug}/settings`);
  done(workspace.slug, "m=role-changed");
}

export async function removeMemberAction(formData: FormData) {
  const { db, workspace, member } = await requireMember(slugOf(formData), "ADMIN");
  const target = await db.workspaceMember.findUnique({ where: { id: String(formData.get("memberId") ?? "") } });
  if (!target || !canRemove(member, target)) done(workspace.slug, "m=not-allowed");
  await db.workspaceMember.delete({ where: { id: target!.id } });
  revalidatePath(`/${workspace.slug}/settings`);
  done(workspace.slug, "m=removed");
}
