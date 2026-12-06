import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { Database } from "@/lib/database.types";
import { DB_SCHEMA } from "@/lib/shared-auth";

let admin: ReturnType<typeof createClient<Database, typeof DB_SCHEMA>> | undefined;

/**
 * Service-role client. Bypasses RLS, so every caller must authorize first
 * (lib/domain/authorize.ts). Server only; never import from client code.
 */
export function getAdminClient() {
  admin ??= createClient<Database, typeof DB_SCHEMA>(env.supabaseUrl, env.serviceRoleKey(), {
    db: { schema: DB_SCHEMA },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}
