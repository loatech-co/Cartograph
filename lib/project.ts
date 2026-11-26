import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import type { Role } from "@/shared/types";

/** Project + the viewer's role, through RLS. Non-members get a 404 (EC3.6). */
export const loadProject = cache(async (projectId: string) => {
  const { supabase, user } = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) notFound();
  const { data: project } = await supabase.from("projects").select("*").eq("id", projectId).maybeSingle();
  if (!project) notFound();
  const { data: me } = await supabase.from("project_members").select("role").eq("project_id", projectId).eq("user_id", user.id).maybeSingle();
  const role = (me?.role ?? "viewer") as Role;
  return { project, role, canEdit: role !== "viewer" && !project.archived_at, isOwner: role === "owner", user, supabase };
});
