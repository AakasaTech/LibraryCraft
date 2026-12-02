import { expect, test } from "@playwright/test";
import { PLANS } from "../lib/billing/plans";

test("landing page works at 375 px with no sideways scroll, and Get started goes to sign-in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("img", { name: /barcode/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /do i need a special scanner/i }).or(page.getByText("Do I need a special scanner?"))).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Get started free" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
});

test("pricing lists every plan from the plan definitions", async ({ page }) => {
  await page.goto("/pricing");
  for (const plan of PLANS) await expect(page.getByRole("heading", { name: plan.name, exact: true })).toBeVisible();
  await expect(page.getByText("Pricing shown at checkout").first()).toBeVisible();
});

test("terms and privacy are reachable from the footer", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { name: "Privacy Policy" })).toBeVisible();
  await page.getByRole("link", { name: "Terms" }).click();
  await expect(page.getByRole("heading", { name: "Terms of Service" })).toBeVisible();
});

test("an unknown URL shows the not-found page with a 404", async ({ page }) => {
  const res = await page.goto("/definitely-not-a-page/nope");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("responses carry security headers", async ({ request }) => {
  for (const path of ["/", "/sign-in"]) {
    const h = (await request.get(path)).headers();
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["referrer-policy"]).toBeTruthy();
    expect(h["strict-transport-security"]).toContain("max-age");
    expect(h["permissions-policy"]).toContain("camera=(self)");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  }
});

test("health, sitemap and robots", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ ok: true });
  expect(await (await request.get("/sitemap.xml")).text()).toContain("/pricing");
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /api/");
});

test("posting the sign-in email form too often is blocked with 429", async ({ request }) => {
  const email = `flood-${Date.now()}@example.test`;
  // Own fake client IP, so this test doesn't use up the shared per-IP allowance the sign-in tests rely on.
  const headers = { "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 250)}` };
  let last = 0;
  for (let i = 0; i < 7; i++) {
    const res = await request.post("/api/auth/signin/resend", { form: { email, csrfToken: "x" }, headers, maxRedirects: 0 });
    last = res.status();
  }
  expect(last).toBe(429);
});
