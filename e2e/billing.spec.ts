import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import Stripe from "stripe";
import { createWorkspaceFor, prisma, signInAsNewUser } from "./helpers";

test.afterAll(() => prisma.$disconnect());

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

test("billing page shows usage and only the upgrades that have a price configured", async ({ page, context }) => {
  const user = await signInAsNewUser(context);
  const { slug } = await createWorkspaceFor(user.id);
  await page.goto(`/${slug}/billing`);

  await expect(page.getByText("Current plan")).toBeVisible();
  await expect(page.getByText("0 of 300")).toBeVisible(); // books
  await expect(page.getByText("1 of 2")).toBeVisible(); // members
  await expect(page.getByRole("button", { name: "Monthly Pro" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Yearly Pro" })).toBeDisabled(); // no price in env
});

test("invite → accept → the member appears; a full Free library can't invite more", async ({ page, context, browser }) => {
  const owner = await signInAsNewUser(context);
  const { slug } = await createWorkspaceFor(owner.id);
  const guestContext = await browser.newContext();
  const guest = await signInAsNewUser(guestContext);
  const guestPage = await guestContext.newPage();

  // Owner invites the guest from Settings
  await page.goto(`/${slug}/settings`);
  const invite = page.getByRole("form", { name: "Invite a member" });
  await invite.getByLabel("Email").fill(guest.email);
  await invite.getByLabel("Role").selectOption("VIEWER");
  await invite.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByText("Invitation sent.")).toBeVisible();
  await expect(page.getByText("Pending invitations")).toBeVisible();

  // The emailed link isn't readable here (the e2e server logs emails), so swap in a token we know.
  const token = randomUUID();
  await prisma.invite.updateMany({ where: { workspace: { slug } }, data: { token: sha256(token) } });

  await guestPage.goto(`/invite/${token}`);
  await expect(guestPage.getByText("as a viewer?")).toBeVisible();
  await guestPage.getByRole("button", { name: "Accept invitation" }).click();
  await expect(guestPage).toHaveURL(new RegExp(`/${slug}$`));
  // Viewers don't get the Scan tab, and typing its address doesn't crash the app
  await expect(guestPage.getByRole("link", { name: "Scan", exact: true })).toHaveCount(0);
  await guestPage.goto(`/${slug}/scan`);
  await expect(guestPage.getByRole("heading", { name: "We couldn't open that." })).toBeVisible();

  // Used links say so
  await guestPage.goto(`/invite/${token}`);
  await expect(guestPage.getByText("This invitation has already been used.")).toBeVisible();

  // Owner sees two members; Free allows 2, so another invite is refused with an upgrade message
  await page.goto(`/${slug}/settings`);
  await expect(page.getByText(guest.email).first()).toBeVisible();
  const full = page.getByRole("form", { name: "Invite a member" });
  await full.getByLabel("Email").fill(`${randomUUID()}@e2e.local`);
  await full.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByText("You've reached the member limit on this plan. Upgrade to add more.")).toBeVisible();
  await guestContext.close();
});

test("an invite for another email address can't be used", async ({ context, browser }) => {
  const owner = await signInAsNewUser(context);
  const { id } = await createWorkspaceFor(owner.id);
  const token = randomUUID();
  await prisma.invite.create({
    data: { workspaceId: id, email: "someone-else@e2e.local", role: "EDITOR", token: sha256(token), expiresAt: new Date(Date.now() + 864e5) },
  });
  const otherContext = await browser.newContext();
  await signInAsNewUser(otherContext);
  const other = await otherContext.newPage();
  await other.goto(`/invite/${token}`);
  await other.getByRole("button", { name: "Accept invitation" }).click();
  await expect(other.getByText("sent to a different email address")).toBeVisible();
  expect(await prisma.workspaceMember.count({ where: { workspaceId: id } })).toBe(1);
  await otherContext.close();
});

test("a signed Stripe webhook upgrades the library, and a forged one is rejected", async ({ page, context, request }) => {
  const user = await signInAsNewUser(context);
  const { id, slug } = await createWorkspaceFor(user.id);
  const stripe = new Stripe("sk_test_e2e");
  const now = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    id: `evt_${randomUUID()}`,
    object: "event",
    type: "customer.subscription.created",
    created: now,
    data: {
      object: {
        id: `sub_${randomUUID()}`,
        object: "subscription",
        status: "active",
        customer: `cus_${randomUUID()}`,
        cancel_at_period_end: false,
        metadata: { workspaceId: id },
        items: { data: [{ price: { id: "price_e2e_pro_month" }, current_period_end: now + 30 * 86400 }] },
      },
    },
  });
  const headers = { "content-type": "application/json" };

  const forged = await request.post("/api/webhooks/stripe", { data: body, headers: { ...headers, "stripe-signature": "t=1,v1=forged" } });
  expect(forged.status()).toBe(400);

  const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: "whsec_e2e" });
  const ok = await request.post("/api/webhooks/stripe", { data: body, headers: { ...headers, "stripe-signature": signature } });
  expect(ok.status()).toBe(200);

  await page.goto(`/${slug}/billing`);
  await expect(page.getByText("Pro", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Manage billing" })).toBeVisible();
  await expect(page.getByText(/^Renews /)).toBeVisible();
});
