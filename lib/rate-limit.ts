import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/client";
import { logger } from "@/lib/log";
import { Prisma } from "@/prisma/generated/client";

export type Rule = { name: string; limit: number; windowSeconds: number };

export const RULES = {
  signInIp: { name: "signin-ip", limit: 10, windowSeconds: 10 * 60 },
  signInEmail: { name: "signin-email", limit: 5, windowSeconds: 60 * 60 },
  isbnLookup: { name: "isbn-lookup", limit: 120, windowSeconds: 60 },
  invites: { name: "invites", limit: 20, windowSeconds: 60 * 60 },
} satisfies Record<string, Rule>;

export type RateResult = { ok: boolean; retryAfterSeconds: number };

/**
 * Fixed-window counter in Postgres: one atomic upsert per call, no extra service. The key is hashed so no raw
 * emails or IPs are stored. Uses the database clock, so app instances can't disagree about the window.
 * Fails open: if the database call fails, the request is allowed and the failure is logged.
 */
export async function rateLimit(rule: Rule, subject: string): Promise<RateResult> {
  const key = createHash("sha256").update(`${rule.name}:${subject.trim().toLowerCase()}`).digest("hex");
  try {
    const [row] = await prisma.$queryRaw<{ count: number; elapsed: number }[]>(Prisma.sql`
      INSERT INTO "RateLimit" ("key", "windowStart", "count")
      VALUES (${key}, now() AT TIME ZONE 'utc', 1)
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimit"."windowStart" <= (now() AT TIME ZONE 'utc') - make_interval(secs => ${rule.windowSeconds}::int)
                       THEN 1 ELSE "RateLimit"."count" + 1 END,
        "windowStart" = CASE WHEN "RateLimit"."windowStart" <= (now() AT TIME ZONE 'utc') - make_interval(secs => ${rule.windowSeconds}::int)
                             THEN now() AT TIME ZONE 'utc' ELSE "RateLimit"."windowStart" END
      RETURNING "count"::int AS "count", EXTRACT(EPOCH FROM ((now() AT TIME ZONE 'utc') - "windowStart"))::float8 AS "elapsed"`);
    return { ok: row.count <= rule.limit, retryAfterSeconds: Math.max(1, Math.ceil(rule.windowSeconds - row.elapsed)) };
  } catch (err) {
    logger.error("rate limit check failed; allowing the request", err, { rule: rule.name });
    return { ok: true, retryAfterSeconds: 0 };
  }
}

/** First hop of x-forwarded-for. Trustworthy on Vercel; behind your own proxy it must set the header (docs/DEPLOY.md). */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown";
}

/** Sign-in emails: limited per IP and per address, so one person can't flood an inbox or burn the Resend quota. */
export async function allowSignInEmail(email: string, headers: Headers): Promise<RateResult> {
  const [ip, address] = await Promise.all([rateLimit(RULES.signInIp, clientIp(headers)), rateLimit(RULES.signInEmail, email)]);
  return ip.ok && address.ok ? { ok: true, retryAfterSeconds: 0 } : { ok: false, retryAfterSeconds: Math.max(ip.retryAfterSeconds, address.retryAfterSeconds) };
}

/** Housekeeping, run by the daily cron: the longest window is an hour, so a day-old row is always expired. */
export async function deleteExpiredRateLimits(): Promise<number> {
  return (await prisma.rateLimit.deleteMany({ where: { windowStart: { lt: new Date(Date.now() - 24 * 3600 * 1000) } } })).count;
}
