import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Signed-in user for Server Components and Actions; redirects to /login when the session is gone (EC1.7). */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?error=session");
  const { data: profile } = await supabase.from("profiles").select("id, email, display_name").eq("id", data.user.id).maybeSingle();
  return { supabase, user: data.user, profile: profile ?? { id: data.user.id, email: data.user.email ?? "", display_name: null } };
});

export const displayName = (p: { display_name: string | null; email: string }) => p.display_name || p.email.split("@")[0];
