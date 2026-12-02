import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/client";
import { PlanLimitError } from "@/lib/billing/limits";
import { safeNext } from "@/lib/auth/next-url";
import { getTenantDb } from "@/lib/db/tenant";
import { acceptInvite, createInvite, findInvite, hashToken, InviteError } from "@/lib/members/invites";
import { assignableRoles, canChangeRole, canInviteAs, canRemove, type Role } from "@/lib/members/rules";
import { createUser, createWorkspaceWithOwner } from "./setup/factories";

const p = (userId: string, role: Role) => ({ userId, role });

describe("member role rules", () => {
  const owner = p("o", "OWNER");
  const admin = p("a", "ADMIN");
  const editor = p("e", "EDITOR");

  it("an owner can hand out ADMIN, EDITOR or VIEWER, but never OWNER", () => {
    expect(assignableRoles("OWNER")).toEqual(["ADMIN", "EDITOR", "VIEWER"]);
    expect(canInviteAs("OWNER", "OWNER")).toBe(false);
  });
  it("an admin can only hand out roles below admin; editors and viewers none", () => {
    expect(assignableRoles("ADMIN")).toEqual(["EDITOR", "VIEWER"]);
    expect(assignableRoles("EDITOR")).toEqual([]);
    expect(assignableRoles("VIEWER")).toEqual([]);
  });
  it("changing roles: not your own, not the owner's, not at or above your level", () => {
    expect(canChangeRole(owner, editor, "ADMIN")).toBe(true);
    expect(canChangeRole(owner, admin, "VIEWER")).toBe(true);
    expect(canChangeRole(owner, p("o", "OWNER"), "VIEWER")).toBe(false); // yourself
    expect(canChangeRole(admin, owner, "VIEWER")).toBe(false);
    expect(canChangeRole(admin, p("a2", "ADMIN"), "VIEWER")).toBe(false); // peer
    expect(canChangeRole(admin, editor, "ADMIN")).toBe(false); // can't promote to your own level
    expect(canChangeRole(admin, editor, "VIEWER")).toBe(true);
    expect(canChangeRole(editor, p("v", "VIEWER"), "EDITOR")).toBe(false);
    expect(canChangeRole(owner, editor, "OWNER")).toBe(false);
  });
  it("removing: the owner can never be removed, admins can't remove admins", () => {
    expect(canRemove(owner, admin)).toBe(true);
    expect(canRemove(admin, editor)).toBe(true);
    expect(canRemove(admin, p("a2", "ADMIN"))).toBe(false);
    expect(canRemove(admin, owner)).toBe(false);
    expect(canRemove(owner, owner)).toBe(false);
    expect(canRemove(editor, p("v", "VIEWER"))).toBe(false);
  });
});

async function setup() {
  const { workspace, user: owner } = await createWorkspaceWithOwner(); // Free plan: 2 members
  const invitee = await createUser();
  return { workspace, owner, invitee, db: getTenantDb(workspace.id) };
}
const invite = (s: Awaited<ReturnType<typeof setup>>, email = s.invitee.email, role: Role = "EDITOR") =>
  createInvite(s.db, s.workspace.id, "OWNER", { email, role });

describe("invites", () => {
  it("stores only a hash of the token, and the raw token finds the invite", async () => {
    const s = await setup();
    const token = await invite(s);
    expect(await prisma.invite.count({ where: { token } })).toBe(0);
    expect(await prisma.invite.count({ where: { token: hashToken(token) } })).toBe(1);
    expect((await findInvite(token))!.workspace.id).toBe(s.workspace.id);
    expect(await findInvite("nope")).toBeNull();
  });

  it("accepting adds the member with the invited role, once", async () => {
    const s = await setup();
    const token = await invite(s, s.invitee.email.toUpperCase(), "VIEWER"); // email case doesn't matter
    expect(await acceptInvite(s.invitee, token)).toEqual({ slug: s.workspace.slug });
    expect(await prisma.workspaceMember.findFirstOrThrow({ where: { workspaceId: s.workspace.id, userId: s.invitee.id } })).toMatchObject({ role: "VIEWER" });
    await expect(acceptInvite(s.invitee, token)).rejects.toMatchObject({ code: "used" });
  });

  it("only works for the invited email address", async () => {
    const s = await setup();
    const token = await invite(s);
    const stranger = await createUser();
    await expect(acceptInvite(stranger, token)).rejects.toMatchObject({ code: "wrong-email" });
    expect(await prisma.workspaceMember.count({ where: { workspaceId: s.workspace.id } })).toBe(1);
  });

  it("rejects expired and unknown tokens", async () => {
    const s = await setup();
    const token = await invite(s);
    const later = new Date(Date.now() + 8 * 864e5);
    await expect(acceptInvite(s.invitee, token, later)).rejects.toMatchObject({ code: "expired" });
    await expect(acceptInvite(s.invitee, "unknown-token")).rejects.toMatchObject({ code: "not-found" });
  });

  it("re-inviting the same email replaces the earlier link", async () => {
    const s = await setup();
    const first = await invite(s);
    const second = await invite(s);
    await expect(acceptInvite(s.invitee, first)).rejects.toMatchObject({ code: "not-found" });
    await expect(acceptInvite(s.invitee, second)).resolves.toBeTruthy();
  });

  it("checks roles and existing members when inviting", async () => {
    const s = await setup();
    await expect(createInvite(s.db, s.workspace.id, "ADMIN", { email: s.invitee.email, role: "ADMIN" })).rejects.toMatchObject({ code: "forbidden-role" });
    await expect(createInvite(s.db, s.workspace.id, "EDITOR", { email: s.invitee.email, role: "VIEWER" })).rejects.toMatchObject({ code: "forbidden-role" });
    await expect(invite(s, s.owner.email)).rejects.toThrow(InviteError); // already a member
  });

  it("enforces the member limit when inviting and again when accepting", async () => {
    const s = await setup(); // Free: 2 members, the owner is one
    const a = await createUser();
    const b = await createUser();
    const tokenA = await invite(s, a.email);
    const tokenB = await invite(s, b.email); // pending invites aren't counted yet (known shortcut)
    await acceptInvite(a, tokenA); // second seat taken
    await expect(invite(s, (await createUser()).email)).rejects.toThrow(PlanLimitError); // full: can't invite more
    await expect(acceptInvite(b, tokenB)).rejects.toThrow(PlanLimitError);
    expect(await prisma.invite.findFirstOrThrow({ where: { token: hashToken(tokenB) } })).toMatchObject({ acceptedAt: null }); // rolled back

    await prisma.workspace.update({ where: { id: s.workspace.id }, data: { planId: "family" } }); // upgrade → the same link works
    await expect(acceptInvite(b, tokenB)).resolves.toBeTruthy();
  });

  it("a double submit can't add the member twice", async () => {
    const s = await setup();
    const token = await invite(s);
    const results = await Promise.allSettled([acceptInvite(s.invitee, token), acceptInvite(s.invitee, token)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.workspaceMember.count({ where: { workspaceId: s.workspace.id, userId: s.invitee.id } })).toBe(1);
  });
});

describe("safeNext", () => {
  it("allows same-site paths only", () => {
    expect(safeNext("/invite/abc")).toBe("/invite/abc");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "invite", "", undefined, 5, "/a\nb"]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
});
