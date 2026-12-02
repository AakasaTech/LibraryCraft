import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/config";
import { PlanLimitError } from "@/lib/billing/limits";
import { logger } from "@/lib/log";
import { acceptInvite, findInvite, InviteError, type InviteErrorCode } from "@/lib/members/invites";

const MESSAGES: Record<InviteErrorCode | "limit" | "failed", string> = {
  "not-found": "This invitation link isn't valid. Ask the library's owner to send a new one.",
  used: "This invitation has already been used.",
  expired: "This invitation has expired. Ask the library's owner to send a new one.",
  "wrong-email": "This invitation was sent to a different email address. Sign in with that address to accept it.",
  "forbidden-role": "This invitation isn't valid.",
  "already-member": "You're already a member of this library.",
  limit: "This library has reached its member limit. Ask the owner to upgrade the plan.",
  failed: "Something went wrong. Please try again.",
};

const ROLE_LABEL = { ADMIN: "an admin", EDITOR: "an editor", VIEWER: "a viewer", OWNER: "the owner" } as const;

export default async function InvitePage({ params, searchParams }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const { error } = await searchParams;
  const session = await auth();
  // Signed-out visitors sign in first (with the same email the invite was sent to), then come straight back here.
  if (!session?.user?.id) redirect(`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`);

  // Accepting is a POST, not this GET: mail scanners and link previews open links, and must not join anyone.
  async function accept() {
    "use server";
    let code: keyof typeof MESSAGES = "failed";
    try {
      const { slug } = await acceptInvite({ id: session!.user!.id!, email: session!.user!.email ?? "" }, token);
      redirect(`/${slug}`);
    } catch (err) {
      if (err instanceof InviteError) code = err.code;
      else if (err instanceof PlanLimitError) code = "limit";
      else if (isRedirect(err)) throw err;
      else logger.error("invite accept failed", err);
    }
    redirect(`/invite/${token}?error=${code}`);
  }

  const invite = await findInvite(token);
  const usable = invite && !invite.acceptedAt && invite.expiresAt > new Date();

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">Library invitation</h1>
      {typeof error === "string" && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {MESSAGES[error as keyof typeof MESSAGES] ?? MESSAGES.failed}
        </p>
      )}
      {usable ? (
        <>
          <p>
            Join <strong>{invite.workspace.name}</strong> as {ROLE_LABEL[invite.role]}?
          </p>
          <form action={accept}>
            <button className="h-12 w-full rounded-lg bg-neutral-900 font-medium text-white">Accept invitation</button>
          </form>
        </>
      ) : (
        !error && <p>{MESSAGES[!invite ? "not-found" : invite.acceptedAt ? "used" : "expired"]}</p>
      )}
      <Link href="/" className="text-sm underline">
        Go to my libraries
      </Link>
    </main>
  );
}

// redirect() throws a special error that must not be swallowed by the catch above.
const isRedirect = (err: unknown) => typeof err === "object" && err !== null && "digest" in err && String((err as { digest: unknown }).digest).startsWith("NEXT_REDIRECT");
