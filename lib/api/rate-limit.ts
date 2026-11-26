import { CartographError } from "@/shared/errors";

const WINDOW_MS = 60_000;
const LIMIT = 120;
const buckets = new Map<string, { start: number; count: number }>();

/**
 * Fixed-window limiter per token (EC12.3). Per server instance: good enough to stop runaway
 * agent loops on Vercel without a paid store. Swap for a Postgres counter if abuse shows up.
 */
export function rateLimit(key: string, limit = LIMIT) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now - b.start > WINDOW_MS) {
    buckets.set(key, { start: now, count: 1 });
    if (buckets.size > 5000) for (const [k, v] of buckets) if (now - v.start > WINDOW_MS) buckets.delete(k);
    return;
  }
  b.count++;
  if (b.count > limit) {
    throw new CartographError("RATE_LIMITED", { details: { retryAfter: Math.ceil((b.start + WINDOW_MS - now) / 1000) } });
  }
}
