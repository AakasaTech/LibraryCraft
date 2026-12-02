import "server-only";
import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/prisma/generated/client";
import { hasFeature, PLANS, type Feature } from "./plans";

export type LimitKind = "member" | "copy" | "coverScan";

const NOUN: Record<LimitKind, string> = { member: "members", copy: "books", coverScan: "cover scans this month" };

export class PlanLimitError extends Error {
  constructor(
    public kind: LimitKind,
    public limit: number,
    public planName: string,
  ) {
    super(`You've reached ${limit} ${NOUN[kind]} on the ${planName} plan. Upgrade to add more.`);
    this.name = "PlanLimitError";
  }
}

export class FeatureLockedError extends Error {
  constructor(public feature: Feature) {
    super("This feature is part of a paid plan. Upgrade to use it.");
    this.name = "FeatureLockedError";
  }
}

const startOfMonthUtc = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

// The plan is read from the database on every call, so an upgrade or downgrade applies immediately.
// Pass `db` when calling inside a transaction so uncommitted rows are counted.
export async function assertWithinPlan(
  workspaceId: string,
  kind: LimitKind,
  db: Prisma.TransactionClient = prisma,
  now = new Date(),
): Promise<void> {
  const workspace = await db.workspace.findUniqueOrThrow({
    where: { id: workspaceId },
    select: {
      plan: { select: { name: true, maxMembers: true, maxCopies: true, monthlyCoverScans: true } },
      _count: { select: { members: true, copies: true } },
    },
  });
  let limit: number | null;
  let used: number;
  if (kind === "member") [limit, used] = [workspace.plan.maxMembers, workspace._count.members];
  else if (kind === "copy") [limit, used] = [workspace.plan.maxCopies, workspace._count.copies];
  else {
    limit = workspace.plan.monthlyCoverScans;
    used = await db.usageEvent.count({ where: { workspaceId, kind: "COVER_SCAN", createdAt: { gte: startOfMonthUtc(now) } } });
  }
  if (limit !== null && used >= limit) throw new PlanLimitError(kind, limit, workspace.plan.name);
}

/** Meters a usage event (e.g. a cover scan). Call after assertWithinPlan(workspaceId, "coverScan"). */
export function recordCoverScan(workspaceId: string, db: Prisma.TransactionClient = prisma) {
  return db.usageEvent.create({ data: { workspaceId, kind: "COVER_SCAN" } });
}

/** Does this workspace's live plan include the feature? */
export async function workspaceHasFeature(workspaceId: string, feature: Feature): Promise<boolean> {
  const { plan } = await prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { plan: { select: { features: true } } } });
  return hasFeature(plan, feature);
}

/** Server actions that use a gated feature call this first. */
export async function requireFeature(workspaceId: string, feature: Feature): Promise<void> {
  if (!(await workspaceHasFeature(workspaceId, feature))) throw new FeatureLockedError(feature);
}

/** Usage against the live plan, for the billing page. */
export async function planUsage(workspaceId: string, now = new Date()) {
  const [workspace, coverScans] = await Promise.all([
    prisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { plan: true, _count: { select: { members: true, copies: true } }, subscription: true },
    }),
    prisma.usageEvent.count({ where: { workspaceId, kind: "COVER_SCAN", createdAt: { gte: startOfMonthUtc(now) } } }),
  ]);
  const { plan } = workspace;
  return {
    plan,
    subscription: workspace.subscription,
    usage: [
      { label: "Books", used: workspace._count.copies, limit: plan.maxCopies },
      { label: "Members", used: workspace._count.members, limit: plan.maxMembers },
      { label: "Cover scans this month", used: coverScans, limit: plan.monthlyCoverScans },
    ],
  };
}

export const planName = (id: string) => PLANS.find((p) => p.id === id)?.name ?? id;
