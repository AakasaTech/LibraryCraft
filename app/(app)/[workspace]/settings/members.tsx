import { formatDay } from "@/lib/lending/overdue";
import { assignableRoles, canChangeRole, canManageMembers, canRemove, type Role } from "@/lib/members/rules";
import { changeRoleAction, inviteAction, removeMemberAction, revokeInviteAction } from "./actions";

export const MEMBER_MESSAGES: Record<string, string> = {
  invalid: "Please enter a valid email address.",
  limit: "You've reached the member limit on this plan. Upgrade to add more.",
  rate: "Too many invitations sent recently. Please try again in an hour.",
  "already-member": "That person is already a member.",
  "forbidden-role": "You can't invite someone to that role.",
  "email-failed": "We couldn't send the invitation email. Please try again.",
  failed: "Something went wrong. Please try again.",
  "not-allowed": "You can't make that change.",
  invited: "Invitation sent. The link works for 7 days.",
  revoked: "Invitation cancelled.",
  "role-changed": "Role updated.",
  removed: "Member removed.",
};
const GOOD = new Set(["invited", "revoked", "role-changed", "removed"]);
const LABEL: Record<Role, string> = { OWNER: "Owner", ADMIN: "Admin", EDITOR: "Editor", VIEWER: "Viewer" };
const select = "h-11 rounded-lg border border-neutral-300 bg-white px-2";

type Props = {
  slug: string;
  me: { userId: string; role: Role };
  members: { id: string; userId: string; role: Role; user: { name: string | null; email: string } }[];
  invites: { id: string; email: string; role: Role; expiresAt: Date }[];
  message?: string;
};

export function Members({ slug, me, members, invites, message }: Props) {
  const manage = canManageMembers(me.role);
  return (
    <section id="members" className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Members</h2>
      {message && MEMBER_MESSAGES[message] && (
        <p role={GOOD.has(message) ? "status" : "alert"} className={`rounded-lg p-3 text-sm ${GOOD.has(message) ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>
          {MEMBER_MESSAGES[message]}
        </p>
      )}
      <ul className="divide-y divide-neutral-200">
        {members.map((m) => {
          const change = manage && canChangeRole(me, m, "VIEWER");
          return (
            <li key={m.id} className="flex flex-col gap-2 py-3">
              <p className="text-sm">
                <span className="font-medium">{m.user.name || m.user.email}</span>
                {m.user.name && <span className="text-neutral-600"> · {m.user.email}</span>}
                {m.userId === me.userId && <span className="text-neutral-600"> (you)</span>}
              </p>
              {change ? (
                <div className="flex flex-wrap gap-2">
                  <form action={changeRoleAction} className="flex gap-2">
                    <input type="hidden" name="workspace" value={slug} />
                    <input type="hidden" name="memberId" value={m.id} />
                    <select name="role" aria-label={`Role for ${m.user.email}`} defaultValue={m.role} className={select}>
                      {assignableRoles(me.role).map((r) => (
                        <option key={r} value={r}>
                          {LABEL[r]}
                        </option>
                      ))}
                    </select>
                    <button className="h-11 rounded-lg border border-neutral-300 px-3 text-sm font-medium">Save role</button>
                  </form>
                  {canRemove(me, m) && (
                    <form action={removeMemberAction}>
                      <input type="hidden" name="workspace" value={slug} />
                      <input type="hidden" name="memberId" value={m.id} />
                      <button className="h-11 rounded-lg border border-red-300 px-3 text-sm font-medium text-red-700">Remove</button>
                    </form>
                  )}
                </div>
              ) : (
                <p className="text-sm text-neutral-600">{LABEL[m.role]}</p>
              )}
            </li>
          );
        })}
      </ul>

      {manage && (
        <>
          {invites.length > 0 && (
            <>
              <h3 className="font-medium">Pending invitations</h3>
              <ul className="divide-y divide-neutral-200 text-sm">
                {invites.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      <span className="block truncate">{i.email}</span>
                      <span className="text-neutral-600">
                        {LABEL[i.role]} · expires {formatDay(i.expiresAt)}
                      </span>
                    </span>
                    <form action={revokeInviteAction}>
                      <input type="hidden" name="workspace" value={slug} />
                      <input type="hidden" name="inviteId" value={i.id} />
                      <button aria-label={`Revoke invitation for ${i.email}`} className="h-11 rounded-lg border border-neutral-300 px-3 font-medium">
                        Revoke
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </>
          )}
          <form action={inviteAction} aria-label="Invite a member" className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-4">
            <h3 className="font-medium">Invite someone</h3>
            <input type="hidden" name="workspace" value={slug} />
            <label className="flex flex-col gap-1 text-sm font-medium">
              Email
              <input name="email" type="email" required maxLength={200} className="h-11 rounded-lg border border-neutral-300 px-3 font-normal" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Role
              <select name="role" defaultValue="EDITOR" className={`${select} font-normal`}>
                {assignableRoles(me.role).map((r) => (
                  <option key={r} value={r}>
                    {LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
            <button className="h-12 rounded-lg bg-neutral-900 font-medium text-white">Send invitation</button>
          </form>
        </>
      )}
    </section>
  );
}
