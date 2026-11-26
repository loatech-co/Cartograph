import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { SettingsNav } from "../settings-nav";
import { TokensView } from "./tokens-view";

export const metadata: Metadata = { title: "API tokens" };

export default async function TokensPage() {
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("api_tokens").select("id, name, prefix, last_used_at, expires_at, revoked_at, created_at").eq("user_id", user.id).order("created_at", { ascending: false });
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-[-0.03em]">Settings</h1>
      <SettingsNav />
      <TokensView tokens={data ?? []} />
    </div>
  );
}
