// Due dates are calendar days, stored as UTC midnight of that day.
// shortcut: "today" is the UTC day, not the owner's local day; add a per-workspace timezone if that bites.

const DAY = 24 * 60 * 60 * 1000;
export const DEFAULT_LOAN_DAYS = 14;

export function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** "YYYY-MM-DD" from a date input → UTC midnight; empty → no due date; anything else → undefined (invalid). */
export function parseDueDate(value: string): Date | null | undefined {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? undefined : d;
}

/** The date input's default: today + 14 days. */
export function defaultDueInput(now: Date): string {
  return new Date(startOfUtcDay(now).getTime() + DEFAULT_LOAN_DAYS * DAY).toISOString().slice(0, 10);
}

/** Overdue from the day after the due day. */
export function isOverdue(dueAt: Date | null, now: Date): boolean {
  return dueAt !== null && dueAt < startOfUtcDay(now);
}

export function daysOverdue(dueAt: Date | null, now: Date): number {
  if (!dueAt) return 0;
  return Math.max(0, Math.round((startOfUtcDay(now).getTime() - startOfUtcDay(dueAt).getTime()) / DAY));
}

export function formatDay(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
