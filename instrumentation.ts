import * as Sentry from "@sentry/nextjs";

// Server-side error tracking only (no browser SDK, to keep the PWA bundle small). Does nothing without SENTRY_DSN.
export function register() {
  if (process.env.SENTRY_DSN && process.env.NEXT_RUNTIME === "nodejs") {
    Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 0 });
  }
}

export const onRequestError = Sentry.captureRequestError;
