// Who may do what to whom in a workspace's member list. Pure, so it's unit-tested without a database.
// There is no ownership transfer: the OWNER row is fixed.

export type Role = "OWNER" | "ADMIN" | "EDITOR" | "VIEWER";
export const RANK: Record<Role, number> = { VIEWER: 0, EDITOR: 1, ADMIN: 2, OWNER: 3 };
export const ASSIGNABLE_ROLES = ["ADMIN", "EDITOR", "VIEWER"] as const;
type Assignable = (typeof ASSIGNABLE_ROLES)[number];

type Person = { userId: string; role: Role };

export const canManageMembers = (role: Role) => RANK[role] >= RANK.ADMIN;

/** The roles an actor may hand out: an OWNER any of them, an ADMIN only below ADMIN. Never OWNER. */
export const assignableRoles = (actor: Role): Assignable[] =>
  actor === "OWNER" ? [...ASSIGNABLE_ROLES] : actor === "ADMIN" ? ["EDITOR", "VIEWER"] : [];

export const canInviteAs = (actor: Role, role: Role) => (assignableRoles(actor) as Role[]).includes(role);

/** Change someone else's role: not yours, not the owner's, nobody at or above your own level, and only to a role you can assign. */
export function canChangeRole(actor: Person, target: Person, newRole: Role): boolean {
  return (
    canManageMembers(actor.role) &&
    actor.userId !== target.userId &&
    target.role !== "OWNER" &&
    RANK[target.role] < RANK[actor.role] &&
    canInviteAs(actor.role, newRole)
  );
}

export function canRemove(actor: Person, target: Person): boolean {
  return canManageMembers(actor.role) && target.role !== "OWNER" && RANK[target.role] < RANK[actor.role];
}
