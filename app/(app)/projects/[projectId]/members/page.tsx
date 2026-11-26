import type { Metadata } from "next";
import { loadProject } from "@/lib/project";
import { MembersView } from "./members-view";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Members" };

export default async function MembersPage({ params }: PageProps<"/projects/[projectId]/members">) {
  const { projectId } = await params;
  const { supabase, isOwner, user, project } = await loadProject(projectId);
  const { data: members } = await supabase.from("project_members").select("user_id, role, created_at").eq("project_id", projectId).order("created_at");
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, email, display_name").in("id", ids) : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  const { data: invites } = isOwner
    ? await supabase.from("project_invites").select("id, email, role, created_at, expires_at").eq("project_id", projectId).is("accepted_at", null).order("created_at")
    : { data: [] };

  return (
    <MembersView
      projectId={projectId}
      meId={user.id}
      signupUrl={`${env.siteUrl}/signup`}
      isOwner={isOwner}
      archived={!!project.archived_at}
      members={(members ?? []).map((m) => ({
        userId: m.user_id,
        role: m.role,
        email: byId.get(m.user_id)?.email ?? "",
        name: byId.get(m.user_id)?.display_name ?? null,
      }))}
      invites={(invites ?? []).map((i) => ({ id: i.id, email: i.email, role: i.role, expired: new Date(i.expires_at) < new Date() }))}
    />
  );
}
