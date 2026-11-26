import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { ERRORS } from "@/shared/errors";
import { AgentSetup } from "./agent-setup";

export const metadata: Metadata = { title: "Connect an agent" };

function isActiveToken(t: { revoked_at: string | null; expires_at: string | null }) {
  return !t.revoked_at && (!t.expires_at || new Date(t.expires_at).getTime() > Date.now());
}

/**
 * Guided setup for the main flow (F6): each step shows whether it's done, the token is created here and
 * dropped straight into the config, and the CLI runs with npx from this app (no source checkout).
 */
export default async function McpSetup({ searchParams }: PageProps<"/docs/mcp">) {
  const sp = await searchParams;
  const { supabase, user } = await requireUser();
  const [{ data: tokens }, { data: memberships }] = await Promise.all([
    supabase.from("api_tokens").select("id, last_used_at, revoked_at, expires_at").eq("user_id", user.id),
    supabase.from("project_members").select("project_id, projects(name)").eq("user_id", user.id),
  ]);
  const active = (tokens ?? []).filter(isActiveToken);
  const projectIds = (memberships ?? []).map((m) => m.project_id);
  const { data: runs } = projectIds.length
    ? await supabase.from("sync_runs").select("id, status, finished_at, map_id").in("project_id", projectIds).order("started_at", { ascending: false }).limit(1)
    : { data: [] };
  const projectNames = (memberships ?? []).map((m) => (m.projects as unknown as { name: string } | null)?.name).filter((n): n is string => !!n);
  const requested = typeof sp.project === "string" ? sp.project : null;

  return (
    <AgentSetup
      siteUrl={env.siteUrl}
      hasToken={active.length > 0}
      agentConnected={active.some((t) => !!t.last_used_at)}
      lastSync={runs?.[0] ? { status: runs[0].status, mapId: runs[0].map_id, finishedAt: runs[0].finished_at } : null}
      projectName={requested && projectNames.includes(requested) ? requested : projectNames[0] ?? "My product"}
      errors={Object.entries(ERRORS).map(([code, e]) => ({ code, hint: e.hint }))}
    />
  );
}
