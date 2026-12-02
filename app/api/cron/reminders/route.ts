import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { sendEmail } from "@/lib/email/resend";
import { OverdueDigestEmail } from "@/lib/email/templates/overdue-digest";
import { overdueDigests } from "@/lib/lending/reminders";
import { logger } from "@/lib/log";
import { deleteExpiredRateLimits } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function authorised(header: string | null): boolean {
  // Fails closed: with no CRON_SECRET configured nobody can run the job.
  if (!env.CRON_SECRET || !header) return false;
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Daily (Vercel Cron, see vercel.json): emails each workspace owner a digest of overdue loans. */
export async function GET(request: Request) {
  if (!authorised(request.headers.get("authorization"))) {
    return Response.json({ error: "Unauthorised" }, { status: 401 });
  }
  let sent = 0;
  let failed = 0;
  for (const digest of await overdueDigests()) {
    try {
      await sendEmail({
        to: digest.owner.email,
        subject: `Overdue books in ${digest.workspace.name}`,
        react: OverdueDigestEmail({
          libraryName: digest.workspace.name,
          loansUrl: `${env.NEXT_PUBLIC_APP_URL}/${digest.workspace.slug}/loans`,
          loans: digest.loans,
        }),
      });
      sent++;
    } catch (err) {
      // One bad address mustn't stop everyone else's digest.
      logger.error("overdue digest failed", err, { workspaceId: digest.workspace.id });
      failed++;
    }
  }
  const expiredRateLimits = await deleteExpiredRateLimits().catch((err) => {
    logger.error("rate limit cleanup failed", err);
    return 0;
  });
  return Response.json({ sent, failed, expiredRateLimits });
}
