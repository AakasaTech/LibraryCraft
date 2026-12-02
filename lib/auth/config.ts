import "server-only";
import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import Google from "next-auth/providers/google";
import Resend from "next-auth/providers/resend";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/db/client";
import { env } from "@/lib/env";

const providers: Provider[] = [
  Resend({
    apiKey: env.RESEND_API_KEY,
    from: env.EMAIL_FROM,
    // Local dev without a Resend key (or e2e, via AUTH_EMAIL_TO_CONSOLE): print the magic link instead of emailing it.
    ...(env.AUTH_EMAIL_TO_CONSOLE === "1" || (!env.RESEND_API_KEY && env.NODE_ENV !== "production")
      ? { sendVerificationRequest: async ({ url }: { url: string }) => console.info(`[auth] magic link: ${url}`) }
      : {}),
  }),
];
if (env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET) providers.unshift(Google);

export const googleEnabled = providers.length > 1;

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "database" },
  // Safe because next-auth replaces the request URL with AUTH_URL when it's set (required in production, lib/env.ts),
  // so a forged Host header can't change where magic links point. With trustHost false, Auth.js rejects every request.
  trustHost: true,
  providers,
  pages: { signIn: "/sign-in", verifyRequest: "/verify" },
});
