import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/client";
import { assertWithinPlan, FeatureLockedError, PlanLimitError, planUsage, recordCoverScan, requireFeature, workspaceHasFeature } from "@/lib/billing/limits";
import { PLANS, planEffect, planForPrice, priceFor } from "@/lib/billing/plans";
import { createWorkspaceWithOwner } from "./setup/factories";

/** A throwaway plan with small limits, so tests don't need hundreds of rows. */
async function tinyPlan(limits: { maxCopies?: number | null; maxMembers?: number | null; monthlyCoverScans?: number }) {
  return prisma.plan.create({
    data: { id: `t-${randomUUID()}`, name: "Tiny", maxCopies: 2, maxMembers: 1, monthlyCoverScans: 2, features: [], ...limits },
  });
}

async function workspaceOn(planId: string) {
  const { workspace } = await createWorkspaceWithOwner();
  await prisma.workspace.update({ where: { id: workspace.id }, data: { planId } });
  return workspace.id;
}

async function addCopies(workspaceId: string, n: number) {
  const edition = await prisma.edition.create({ data: { title: "Bulk", authors: [], source: "MANUAL" } });
  await prisma.copy.createMany({ data: Array.from({ length: n }, () => ({ workspaceId, editionId: edition.id })) });
}

describe("plan limits are read live", () => {
  it("blocks the copy that goes over the limit, and an upgrade lifts it at once", async () => {
    const id = await workspaceOn((await tinyPlan({ maxCopies: 2 })).id);
    await addCopies(id, 1);
    await expect(assertWithinPlan(id, "copy")).resolves.toBeUndefined();
    await addCopies(id, 1);
    await expect(assertWithinPlan(id, "copy")).rejects.toThrow(PlanLimitError);
    await expect(assertWithinPlan(id, "copy")).rejects.toThrow(/2 books on the Tiny plan/);

    await prisma.workspace.update({ where: { id }, data: { planId: "pro" } }); // what the webhook does
    await expect(assertWithinPlan(id, "copy")).resolves.toBeUndefined();
  });

  it("downgrading blocks adds but removes nothing", async () => {
    const id = await workspaceOn("pro");
    await addCopies(id, 3);
    await prisma.workspace.update({ where: { id }, data: { planId: (await tinyPlan({ maxCopies: 2 })).id } });
    await expect(assertWithinPlan(id, "copy")).rejects.toThrow(PlanLimitError);
    expect(await prisma.copy.count({ where: { workspaceId: id } })).toBe(3);
  });

  it("limits members (null means unlimited)", async () => {
    const limited = await workspaceOn((await tinyPlan({ maxMembers: 1 })).id); // the owner already fills it
    await expect(assertWithinPlan(limited, "member")).rejects.toThrow(/1 members/);
    const unlimited = await workspaceOn((await tinyPlan({ maxMembers: null })).id);
    await expect(assertWithinPlan(unlimited, "member")).resolves.toBeUndefined();
  });

  it("counts cover scans per calendar month (UTC)", async () => {
    const id = await workspaceOn((await tinyPlan({ monthlyCoverScans: 2 })).id);
    const now = new Date("2026-06-15T12:00:00Z");
    // Two scans last month don't count against June.
    await prisma.usageEvent.createMany({ data: [{ workspaceId: id, kind: "COVER_SCAN", createdAt: new Date("2026-05-31T23:59:59Z") }, { workspaceId: id, kind: "COVER_SCAN", createdAt: new Date("2026-05-02T00:00:00Z") }] });
    await expect(assertWithinPlan(id, "coverScan", prisma, now)).resolves.toBeUndefined();
    await prisma.usageEvent.createMany({ data: [{ workspaceId: id, kind: "COVER_SCAN", createdAt: new Date("2026-06-01T00:00:00Z") }, { workspaceId: id, kind: "COVER_SCAN", createdAt: new Date("2026-06-10T00:00:00Z") }] });
    await expect(assertWithinPlan(id, "coverScan", prisma, now)).rejects.toThrow(/2 cover scans this month/);
    // Next month starts fresh.
    await expect(assertWithinPlan(id, "coverScan", prisma, new Date("2026-07-01T00:00:00Z"))).resolves.toBeUndefined();
  });

  it("recordCoverScan feeds planUsage", async () => {
    const id = await workspaceOn("free");
    await recordCoverScan(id);
    const { usage, plan } = await planUsage(id);
    expect(plan.id).toBe("free");
    expect(usage).toEqual([
      { label: "Books", used: 0, limit: 300 },
      { label: "Members", used: 1, limit: 2 },
      { label: "Cover scans this month", used: 1, limit: 10 },
    ]);
  });
});

describe("feature flags", () => {
  it("Free lacks the paid features; Pro has them", async () => {
    const free = await workspaceOn("free");
    const pro = await workspaceOn("pro");
    for (const feature of ["bulkScan", "csv", "borrowerReminders"] as const) {
      expect(await workspaceHasFeature(free, feature)).toBe(false);
      await expect(requireFeature(free, feature)).rejects.toThrow(FeatureLockedError);
      await expect(requireFeature(pro, feature)).resolves.toBeUndefined();
    }
    expect(await workspaceHasFeature(free, "coverScan")).toBe(true); // Free gets 10 scans a month
    expect(await workspaceHasFeature(pro, "orgTools")).toBe(false);
    expect(await workspaceHasFeature(await workspaceOn("organisation"), "orgTools")).toBe(true);
  });
});

describe("plans.ts", () => {
  it("matches the seeded Plan rows", async () => {
    const rows = await prisma.plan.findMany({ where: { id: { in: PLANS.map((p) => p.id) } } });
    expect(rows).toHaveLength(PLANS.length);
    for (const def of PLANS) {
      const row = rows.find((r) => r.id === def.id)!;
      expect({ ...row, features: [...row.features].sort() }).toMatchObject({
        name: def.name,
        maxCopies: def.maxCopies,
        maxMembers: def.maxMembers,
        monthlyCoverScans: def.monthlyCoverScans,
        features: [...def.features].sort(),
      });
    }
  });

  it("maps Stripe price ids from env, both ways", () => {
    const env = { STRIPE_PRICE_PRO_MONTHLY: "price_a", STRIPE_PRICE_FAMILY_YEARLY: "price_b", STRIPE_PRICE_ORG_MONTHLY: "" };
    expect(priceFor("pro", "month", env)).toBe("price_a");
    expect(priceFor("pro", "year", env)).toBeNull();
    expect(priceFor("organisation", "month", env)).toBeNull(); // empty string = not set
    expect(planForPrice("price_b", env)).toBe("family");
    expect(planForPrice("price_zzz", env)).toBeNull();
  });

  it("decides what each Stripe status means for the plan", () => {
    for (const s of ["active", "trialing", "past_due"]) expect(planEffect(s)).toBe("keep-paid");
    for (const s of ["canceled", "unpaid", "incomplete_expired", "paused"]) expect(planEffect(s)).toBe("free");
    expect(planEffect("incomplete")).toBe("unchanged");
  });
});
