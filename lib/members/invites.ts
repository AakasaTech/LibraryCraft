import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db/client";
import type { TenantDb } from "@/lib/db/tenant";
import { assertWithinPlan } from "@/lib/billing/limits";
import type { MemberRole } from "@/prisma/generated/client";
import { canInviteAs } from "./rules";

export const INVITE_DAYS = 7;

export type InviteErrorCode = "forbidden-role" | "already-member" | "not-found" | "used" | "expired" | "wrong-email";
export class InviteError extends Error {
  constructor(public code: InviteErrorCode) {
    super(code);
    this.name = "InviteError";
  }
}

// Only a hash is stored, so a database leak doesn't hand out working invite links.
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Creates (or replaces) the pending invite for an email. Returns the raw token for the emailed link. */
export async function createInvite(
  db: TenantDb,
  workspaceId: string,
  actorRole: MemberRole,
  input: { email: string; role: MemberRole },
  now = new Date(),
): Promise<string> {
  if (!canInviteAs(actorRole, input.role)) throw new InviteError("forbidden-role");
  const email = input.email.trim().toLowerCase();
  const alreadyMember = await db.workspaceMember.count({ where: { user: { email: { equals: email, mode: "insensitive" } } } });
  if (alreadyMember > 0) throw new InviteError("already-member");
  // shortcut: counts members only, not pending invites; extra invites beyond the seats fail when accepted.
  await assertWithinPlan(workspaceId, "member");

  const token = randomBytes(32).toString("base64url");
  await db.invite.deleteMany({ where: { email, acceptedAt: null } });
  await db.invite.create({
    data: { workspaceId, email, role: input.role, token: hashToken(token), expiresAt: new Date(now.getTime() + INVITE_DAYS * 864e5) },
  });
  return token;
}

/** Looks up an invite by its emailed token. Global on purpose: the person accepting isn't a member yet. */
export async function findInvite(token: string) {
  return prisma.invite.findUnique({ where: { token: hashToken(token) }, include: { workspace: { select: { id: true, name: true, slug: true } } } });
}

/** Accepts an invite for the signed-in user. The seat limit is checked here, when the member is actually added. */
export async function acceptInvite(user: { id: string; email: string }, token: string, now = new Date()): Promise<{ slug: string }> {
  const invite = await findInvite(token);
  if (!invite) throw new InviteError("not-found");
  if (invite.acceptedAt) throw new InviteError("used");
  if (invite.expiresAt < now) throw new InviteError("expired");
  // The link is a bearer token, so it only works for the address it was sent to.
  if (invite.email.toLowerCase() !== user.email.toLowerCase()) throw new InviteError("wrong-email");

  await prisma.$transaction(async (tx) => {
    // Claim the invite first so a double-click can't add the member twice.
    const claimed = await tx.invite.updateMany({ where: { id: invite.id, acceptedAt: null }, data: { acceptedAt: now } });
    if (claimed.count === 0) throw new InviteError("used");
    const existing = await tx.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId: user.id } } });
    if (existing) return;
    await assertWithinPlan(invite.workspaceId, "member", tx);
    await tx.workspaceMember.create({ data: { workspaceId: invite.workspaceId, userId: user.id, role: invite.role } });
  });
  return { slug: invite.workspace.slug };
}
