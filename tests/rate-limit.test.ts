import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db/client";
import { allowSignInEmail, clientIp, deleteExpiredRateLimits, rateLimit, type Rule } from "@/lib/rate-limit";

const rule = (limit: number, windowSeconds = 60): Rule => ({ name: `t-${randomUUID()}`, limit, windowSeconds });
const keyOf = (r: Rule, subject: string) => createHash("sha256").update(`${r.name}:${subject}`).digest("hex");

describe("rateLimit", () => {
  it("allows up to the limit, then blocks with a retry time", async () => {
    const r = rule(3);
    for (let i = 0; i < 3; i++) expect((await rateLimit(r, "a")).ok).toBe(true);
    const blocked = await rateLimit(r, "a");
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it("counts each subject and each rule separately", async () => {
    const r = rule(1);
    expect((await rateLimit(r, "a")).ok).toBe(true);
    expect((await rateLimit(r, "a")).ok).toBe(false);
    expect((await rateLimit(r, "b")).ok).toBe(true);
    expect((await rateLimit(rule(1), "a")).ok).toBe(true);
  });

  it("starts a fresh window once the old one has expired", async () => {
    const r = rule(1, 60);
    await rateLimit(r, "a");
    expect((await rateLimit(r, "a")).ok).toBe(false);
    await prisma.rateLimit.update({ where: { key: keyOf(r, "a") }, data: { windowStart: new Date(Date.now() - 61_000) } });
    expect((await rateLimit(r, "a")).ok).toBe(true);
    expect((await prisma.rateLimit.findUniqueOrThrow({ where: { key: keyOf(r, "a") } })).count).toBe(1);
  });

  it("is atomic: concurrent calls never let more than the limit through", async () => {
    const r = rule(5);
    const results = await Promise.all(Array.from({ length: 20 }, () => rateLimit(r, "burst")));
    expect(results.filter((x) => x.ok)).toHaveLength(5);
  });

  it("ignores case and surrounding spaces, and stores only a hash", async () => {
    const r = rule(1);
    await rateLimit(r, "Person@Example.com");
    expect((await rateLimit(r, " person@example.com ")).ok).toBe(false);
    const rows = await prisma.rateLimit.findMany({ where: { key: keyOf(r, "person@example.com") } });
    expect(rows).toHaveLength(1);
    expect(rows[0].key).not.toContain("example");
  });

  it("fails open when the database is unavailable", async () => {
    const spy = vi.spyOn(prisma, "$queryRaw").mockRejectedValueOnce(new Error("db down"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await rateLimit(rule(1), "a")).toEqual({ ok: true, retryAfterSeconds: 0 });
    spy.mockRestore();
    quiet.mockRestore();
  });

  it("deletes only rows that are a day old or more", async () => {
    const old = rule(1);
    const fresh = rule(1);
    await rateLimit(old, "x");
    await rateLimit(fresh, "x");
    await prisma.rateLimit.update({ where: { key: keyOf(old, "x") }, data: { windowStart: new Date(Date.now() - 25 * 3600 * 1000) } });
    await deleteExpiredRateLimits();
    expect(await prisma.rateLimit.count({ where: { key: keyOf(old, "x") } })).toBe(0);
    expect(await prisma.rateLimit.count({ where: { key: keyOf(fresh, "x") } })).toBe(1);
  });
});

describe("sign-in limits", () => {
  it("blocks the sixth email to one address, whatever the IP", async () => {
    const email = `${randomUUID()}@limit.test`;
    for (let i = 0; i < 5; i++) {
      expect((await allowSignInEmail(email, new Headers({ "x-forwarded-for": `10.0.0.${i}` }))).ok).toBe(true);
    }
    expect((await allowSignInEmail(email, new Headers({ "x-forwarded-for": "10.9.9.9" }))).ok).toBe(false);
  });

  it("blocks the eleventh request from one IP, whatever the address", async () => {
    const headers = new Headers({ "x-forwarded-for": `203.0.113.${Math.floor(Math.random() * 250)}, 70.0.0.1` });
    for (let i = 0; i < 10; i++) expect((await allowSignInEmail(`${randomUUID()}@limit.test`, headers)).ok).toBe(true);
    expect((await allowSignInEmail(`${randomUUID()}@limit.test`, headers)).ok).toBe(false);
  });
});

describe("clientIp", () => {
  it("uses the first x-forwarded-for hop, then x-real-ip, then 'unknown'", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }))).toBe("1.2.3.4");
    expect(clientIp(new Headers({ "x-real-ip": "9.9.9.9" }))).toBe("9.9.9.9");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
