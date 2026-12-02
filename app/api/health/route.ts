import { prisma } from "@/lib/db/client";
import { logger } from "@/lib/log";

export const dynamic = "force-dynamic";

/** For Docker HEALTHCHECK, uptime monitors and load balancers: 200 only if the database answers. */
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ ok: true });
  } catch (err) {
    logger.error("health check failed", err);
    return Response.json({ ok: false }, { status: 503 });
  }
}
