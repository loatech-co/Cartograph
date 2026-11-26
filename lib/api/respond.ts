import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { CartographError, isCartographError } from "@/shared/errors";
import { userFromToken } from "@/lib/domain/tokens";
import { rateLimit } from "@/lib/api/rate-limit";

export const ok = <T>(data: T, status = 200) => NextResponse.json(data, { status });

/** Convert anything thrown into a typed error body. Unknown errors get an id and are logged, never leaked. */
export function toCartographError(e: unknown): CartographError {
  if (isCartographError(e)) return e;
  if (e instanceof z.ZodError) {
    return new CartographError("VALIDATION_FAILED", { details: e.issues.map((i) => ({ path: i.path.join("."), problem: i.message })) });
  }
  const pg = e as { code?: string; message?: string };
  if (pg?.message?.includes("LAST_OWNER")) return new CartographError("LAST_OWNER");
  if (pg?.code === "23505") return new CartographError("CONFLICT", { details: pg.message });
  if (pg?.code === "23514") return new CartographError("VALIDATION_FAILED", { details: pg.message });
  const id = randomUUID();
  console.error(`[cartograph] ${id}`, e);
  return new CartographError("INTERNAL", { details: { errorId: id } });
}

export function fail(e: unknown) {
  const err = toCartographError(e);
  const headers: Record<string, string> = {};
  if (err.code === "RATE_LIMITED") headers["Retry-After"] = String((err.details as { retryAfter?: number })?.retryAfter ?? 60);
  return NextResponse.json({ error: err.toJSON() }, { status: err.status, headers });
}

const MAX_BODY = 4 * 1024 * 1024;

export async function readJson(req: Request): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY) throw new CartographError("PAYLOAD_TOO_LARGE");
  const text = await req.text();
  if (text.length > MAX_BODY) throw new CartographError("PAYLOAD_TOO_LARGE");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new CartographError("VALIDATION_FAILED", { message: "The body isn't valid JSON." });
  }
}

/** Wrap a token-authenticated REST handler: auth, rate limit (EC12.3), typed errors. */
export function withToken<C>(handler: (ctx: { req: Request; userId: string; params: C }) => Promise<Response>) {
  return async (req: Request, context: { params: Promise<C> }) => {
    try {
      const { userId, tokenId } = await userFromToken(req.headers.get("authorization"));
      rateLimit(tokenId);
      return await handler({ req, userId, params: await context.params });
    } catch (e) {
      return fail(e);
    }
  };
}
