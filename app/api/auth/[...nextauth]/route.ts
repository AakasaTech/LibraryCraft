import type { NextRequest } from "next/server";
import { handlers } from "@/lib/auth/config";
import { allowSignInEmail } from "@/lib/rate-limit";

export const { GET } = handlers;

// Rate-limit the endpoint that sends magic links, so direct POSTs can't bypass the sign-in form's check.
export async function POST(req: NextRequest) {
  if (new URL(req.url).pathname.endsWith("/signin/resend")) {
    const email = String((await req.clone().formData()).get("email") ?? "");
    const { ok, retryAfterSeconds } = await allowSignInEmail(email, req.headers);
    if (!ok) {
      return new Response("Too many sign-in attempts. Try again later.", { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } });
    }
  }
  return handlers.POST(req);
}
