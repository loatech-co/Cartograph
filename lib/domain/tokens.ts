import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { CartographError } from "@/shared/errors";
import { getAdminClient } from "@/lib/supabase/admin";

export const TOKEN_PREFIX = "cgt_";
export const MAX_ACTIVE_TOKENS = 20;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** New random token. The plain value is returned once and never stored (EC2.3, EC2.6). */
export function generateToken() {
  const secret = randomBytes(32).toString("base64url");
  const token = `${TOKEN_PREFIX}${secret}`;
  return { token, prefix: token.slice(0, 12), hash: hashToken(token) };
}

export const randomShareToken = () => randomBytes(32).toString("base64url");

/** Resolve a bearer token to its user (EC2.4). Updates last_used_at at most once a minute. */
export async function userFromToken(raw: string | null | undefined): Promise<{ userId: string; tokenId: string }> {
  if (!raw) throw new CartographError("AUTH_REQUIRED");
  const token = raw.replace(/^Bearer\s+/i, "").trim();
  if (!token.startsWith(TOKEN_PREFIX) || token.length < 20) throw new CartographError("TOKEN_INVALID");
  const admin = getAdminClient();
  const { data, error } = await admin
    .from("api_tokens")
    .select("id, user_id, revoked_at, expires_at, last_used_at")
    .eq("token_hash", hashToken(token))
    .maybeSingle();
  if (error) throw new CartographError("INTERNAL", { details: error.message });
  if (!data) throw new CartographError("TOKEN_INVALID");
  if (data.revoked_at) throw new CartographError("TOKEN_REVOKED");
  if (data.expires_at && new Date(data.expires_at) < new Date()) throw new CartographError("TOKEN_EXPIRED");
  const last = data.last_used_at ? new Date(data.last_used_at).getTime() : 0;
  if (Date.now() - last > 60_000) {
    await admin.from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  }
  return { userId: data.user_id, tokenId: data.id };
}
