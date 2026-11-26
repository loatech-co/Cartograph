/** Only same-site relative paths are allowed as post-login destinations (EC1.5). */
export function safeNext(next: string | null | undefined, fallback = "/projects"): string {
  if (!next || typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/^\/(login|signup|auth)/.test(next)) return fallback;
  return next;
}
