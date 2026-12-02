/** A post-sign-in destination from a query string: same-site paths only, otherwise "/" (no open redirect). */
export function safeNext(next: unknown): string {
  return typeof next === "string" && /^\/(?![/\\])/.test(next) && !/[\r\n]/.test(next) ? next : "/";
}
