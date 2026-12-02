import Link from "next/link";
import { signOut } from "@/lib/auth/config";
import { requireMember } from "@/lib/auth/guards";
import { canManageMembers } from "@/lib/members/rules";
import { Members } from "./members";

export default async function SettingsPage({ params, searchParams }: PageProps<"/[workspace]/settings">) {
  const { workspace: slug } = await params;
  const { m } = await searchParams;
  const { db, member, user } = await requireMember(slug);
  const manage = canManageMembers(member.role);
  const [members, invites] = await Promise.all([
    db.workspaceMember.findMany({ include: { user: { select: { name: true, email: true } } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    manage ? db.invite.findMany({ where: { acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: [{ expiresAt: "asc" }, { id: "asc" }] }) : [],
  ]);

  async function signOutAction() {
    "use server";
    await signOut({ redirectTo: "/sign-in" });
  }
  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {manage && (
        <Link href={`/${slug}/billing`} className="flex h-12 items-center rounded-lg border border-neutral-300 px-4 font-medium">
          Plan and billing
        </Link>
      )}
      <Members slug={slug} me={{ userId: user.id, role: member.role }} members={members} invites={invites} message={typeof m === "string" ? m : undefined} />
      <form action={signOutAction}>
        <button className="h-11 rounded-lg border border-neutral-300 px-4 font-medium">Sign out</button>
      </form>
    </section>
  );
}
