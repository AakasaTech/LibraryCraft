import "server-only";
import type { ReactElement } from "react";
import { render } from "@react-email/components";
import { Resend } from "resend";
import { env } from "@/lib/env";

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

/** Sends a React Email template. Without a Resend key (or in e2e) the email is logged instead. */
export async function sendEmail({ to, subject, react }: { to: string; subject: string; react: ReactElement }) {
  const [html, text] = await Promise.all([render(react), render(react, { plainText: true })]);
  if (!resend || env.AUTH_EMAIL_TO_CONSOLE === "1") {
    console.info(`[email] to=${to} subject=${JSON.stringify(subject)}\n${text}`);
    return;
  }
  const { error } = await resend.emails.send({ from: env.EMAIL_FROM, to, subject, html, text });
  if (error) throw new Error(`Resend failed: ${error.name}: ${error.message}`);
}
