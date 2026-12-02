import { beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db/client";
import { createWorkspaceWithOwner } from "./setup/factories";

// Before any import: lib/env.ts reads process.env once, when it's first loaded.
const { sendEmail } = vi.hoisted(() => {
  process.env.CRON_SECRET = "test-cron-secret";
  return { sendEmail: vi.fn<(msg: { to: string; subject: string }) => Promise<void>>(async () => {}) };
});
vi.mock("@/lib/email/resend", () => ({ sendEmail }));

let GET: (req: Request) => Promise<Response>;
beforeAll(async () => {
  ({ GET } = await import("@/app/api/cron/reminders/route"));
});

const call = (auth?: string) =>
  GET(new Request("http://localhost/api/cron/reminders", { headers: auth ? { authorization: auth } : {} }));

describe("cron reminders route", () => {
  it("rejects requests without the right bearer token", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call("test-cron-secret")).status).toBe(401);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("emails the owner of a workspace with overdue loans", async () => {
    const { workspace, user } = await createWorkspaceWithOwner();
    const edition = await prisma.edition.create({ data: { title: "Late book", authors: [], source: "MANUAL" } });
    const copy = await prisma.copy.create({ data: { workspaceId: workspace.id, editionId: edition.id } });
    const borrower = await prisma.borrower.create({ data: { workspaceId: workspace.id, name: "Sunil" } });
    await prisma.loan.create({
      data: { workspaceId: workspace.id, copyId: copy.id, borrowerId: borrower.id, dueAt: new Date(Date.now() - 5 * 864e5) },
    });

    const res = await call("Bearer test-cron-secret");
    expect(res.status).toBe(200);
    expect((await res.json()).sent).toBeGreaterThanOrEqual(1);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: user.email, subject: "Overdue books in WS" }));
  });
});
