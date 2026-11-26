import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import type { Database } from "@/lib/database.types";

let admin: ReturnType<typeof createClient<Database>> | undefined;

/**
 * Service-role client. Bypasses RLS, so every caller must authorize first
 * (lib/domain/authorize.ts). Server only; never import from client code.
 */
export function getAdminClient() {
  admin ??= createClient<Database>(env.supabaseUrl, env.serviceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}
