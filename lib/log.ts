import "server-only";
import * as Sentry from "@sentry/nextjs";

// One JSON line per event, so a log host (Vercel, Docker, Loki...) can filter on level and fields.
// Never pass emails, tokens or request bodies as fields. Errors are also sent to Sentry when SENTRY_DSN is set.

type Fields = Record<string, unknown>;

function line(level: "info" | "warn" | "error", msg: string, fields: Fields) {
  const out = JSON.stringify({ level, msg, time: new Date().toISOString(), ...fields });
  (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(out);
}

const describe = (err: unknown): Fields =>
  err instanceof Error ? { error: { name: err.name, message: err.message, stack: err.stack } } : err === undefined ? {} : { error: String(err) };

export const logger = {
  info: (msg: string, fields: Fields = {}) => line("info", msg, fields),
  warn: (msg: string, fields: Fields = {}) => line("warn", msg, fields),
  /** `err` is whatever was caught; it's logged with its stack and reported to Sentry. */
  error: (msg: string, err?: unknown, fields: Fields = {}) => {
    line("error", msg, { ...fields, ...describe(err) });
    Sentry.captureException(err instanceof Error ? err : new Error(msg), { extra: { msg, ...fields } });
  },
};
