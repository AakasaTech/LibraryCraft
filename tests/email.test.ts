import { createElement } from "react";
import { render } from "@react-email/components";
import { describe, expect, it } from "vitest";
import { OverdueDigestEmail } from "@/lib/email/templates/overdue-digest";

describe("overdue digest email", () => {
  it("renders each overdue loan and a link to the loans page", async () => {
    const email = createElement(OverdueDigestEmail, {
      libraryName: "Our Books",
      loansUrl: "https://librarycraft.aakasa.dev/our-books/loans",
      loans: [
        { title: "Dune", borrower: "Nimal", dueAt: new Date("2026-11-20T00:00:00Z"), daysOverdue: 9 },
        { title: "Emma", borrower: "Kamala", dueAt: new Date("2026-11-28T00:00:00Z"), daysOverdue: 1 },
      ],
    });
    const text = await render(email, { plainText: true });
    expect(text).toContain("2 BOOKS ARE OVERDUE"); // plain text upper-cases headings
    expect(text).toContain("Dune with Nimal, due 20 Nov 2026 (9 days overdue)");
    expect(text).toContain("Emma with Kamala, due 28 Nov 2026 (1 day overdue)");
    expect(await render(email)).toContain('href="https://librarycraft.aakasa.dev/our-books/loans"');
  });
});
