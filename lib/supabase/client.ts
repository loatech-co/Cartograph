"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/database.types";

let client: ReturnType<typeof createBrowserClient<Database, "cartograph">> | undefined;

/** Browser Supabase client (one per tab). RLS applies. */
export function getBrowserClient() {
  // Tables live in the `cartograph` schema of the shared loatech-apps project (see lib/shared-auth.ts).
  client ??= createBrowserClient<Database, "cartograph">(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    db: { schema: "cartograph" },
  });
  return client;
}
