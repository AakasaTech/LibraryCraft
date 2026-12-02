import "server-only";
import { prisma } from "@/lib/db/client";
import { displayBook } from "@/lib/catalogue/display";
import { daysOverdue, startOfUtcDay } from "./overdue";

export type OverdueDigest = {
  workspace: { id: string; name: string; slug: string };
  owner: { email: string; name: string | null };
  loans: { title: string; borrower: string; dueAt: Date; daysOverdue: number }[];
};

/**
 * Every workspace's overdue loans, grouped per workspace, for the daily owner digest.
 * Deliberately cross-tenant (the cron job serves all workspaces): one query instead of one per workspace.
 * Only the cron route may call this; never from a request a user can trigger.
 */
export async function overdueDigests(now = new Date()): Promise<OverdueDigest[]> {
  const loans = await prisma.loan.findMany({
    where: { returnedAt: null, dueAt: { lt: startOfUtcDay(now) } },
    include: {
      borrower: { select: { name: true } },
      copy: { include: { edition: { select: { title: true, authors: true } } } },
      workspace: { select: { id: true, name: true, slug: true, owner: { select: { email: true, name: true } } } },
    },
    orderBy: [{ workspaceId: "asc" }, { dueAt: "asc" }],
  });
  const byWorkspace = new Map<string, OverdueDigest>();
  for (const loan of loans) {
    const { owner, ...workspace } = loan.workspace;
    let digest = byWorkspace.get(workspace.id);
    if (!digest) byWorkspace.set(workspace.id, (digest = { workspace, owner, loans: [] }));
    digest.loans.push({
      title: displayBook(loan.copy).title,
      borrower: loan.borrower.name,
      dueAt: loan.dueAt!,
      daysOverdue: daysOverdue(loan.dueAt, now),
    });
  }
  return [...byWorkspace.values()];
}
