import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth, googleEnabled, signIn } from "@/lib/auth/config";
import { safeNext } from "@/lib/auth/next-url";
import { allowSignInEmail } from "@/lib/rate-limit";

const emailSchema = z.object({ email: z.email() });

async function signInWithEmail(formData: FormData) {
  "use server";
  const parsed = emailSchema.safeParse({ email: formData.get("email") });
  const next = safeNext(formData.get("next"));
  if (!parsed.success) redirect(`/sign-in?error=email&next=${encodeURIComponent(next)}`);
  if (!(await allowSignInEmail(parsed.data.email, await headers())).ok) redirect(`/sign-in?error=rate&next=${encodeURIComponent(next)}`);
  await signIn("resend", { email: parsed.data.email, redirectTo: next });
}

async function signInWithGoogle(formData: FormData) {
  "use server";
  await signIn("google", { redirectTo: safeNext(formData.get("next")) });
}

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { error, next: nextParam } = await searchParams;
  const next = safeNext(nextParam); // e.g. /invite/<token>: where to go once signed in
  if ((await auth())?.user) redirect(next);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Sign in to LibraryCraft</h1>
      {googleEnabled && (
        <form action={signInWithGoogle}>
          <input type="hidden" name="next" value={next} />
          <button className="h-12 w-full rounded-lg border border-neutral-300 font-medium">Continue with Google</button>
        </form>
      )}
      <form action={signInWithEmail} className="flex flex-col gap-3">
        <input type="hidden" name="next" value={next} />
        <label htmlFor="email" className="text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          className="h-12 rounded-lg border border-neutral-300 px-3"
        />
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error === "email"
              ? "Enter a valid email address."
              : error === "rate"
                ? "Too many sign-in attempts. Please wait a few minutes and try again."
                : "Sign-in failed. Please try again."}
          </p>
        )}
        <button className="h-12 rounded-lg bg-neutral-900 font-medium text-white">Email me a sign-in link</button>
      </form>
    </main>
  );
}
