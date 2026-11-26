export function slugify(name: string): string {
  const s = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return s || "project";
}

/** EC3.1: duplicate names get a numeric suffix. */
export function uniqueSlug(base: string, taken: string[]): string {
  const set = new Set(taken);
  if (!set.has(base)) return base;
  for (let i = 2; i < 1000; i++) if (!set.has(`${base}-${i}`)) return `${base}-${i}`;
  return `${base}-${Date.now()}`;
}

/** Call after baseUrlProblem() returned null. */
export function normalizeBaseUrl(input: string | null | undefined): string | null {
  const v = (input ?? "").trim();
  if (!v) return null;
  return new URL(v).toString().replace(/\/$/, "");
}

/** Returns an error message or null (EC3.2). */
export function baseUrlProblem(input: string | null | undefined): string | null {
  const v = (input ?? "").trim();
  if (!v) return null;
  try {
    const url = new URL(v);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "Use a link that starts with http:// or https://";
    return null;
  } catch {
    return "That isn't a valid link. Example: https://app.example.com";
  }
}
