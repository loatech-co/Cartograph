import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import type { Database } from "@/lib/database.types";
import { DB_SCHEMA } from "@/lib/shared-auth";

/** Supabase client bound to the signed-in user's cookies. RLS applies. */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient<Database, typeof DB_SCHEMA>(env.supabaseUrl, env.supabaseAnonKey, {
    db: { schema: DB_SCHEMA },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: the proxy refreshes the session instead.
        }
      },
    },
  });
}
