import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { displayName, requireUser } from "@/lib/auth";
import { loadMapContent } from "@/lib/domain/load-map";
import { MapEditor } from "@/components/canvas/map-editor";
import { env } from "@/lib/env";

export async function generateMetadata({ params }: PageProps<"/maps/[mapId]">): Promise<Metadata> {
  const { mapId } = await params;
  const { supabase } = await requireUser();
  const { data } = await supabase.from("maps").select("name").eq("id", mapId).maybeSingle();
  return { title: data?.name ?? "Map" };
}

export default async function MapPage({ params, searchParams }: PageProps<"/maps/[mapId]">) {
  const { mapId } = await params;
  const screenParam = (await searchParams).screen;
  if (!/^[0-9a-f-]{36}$/i.test(mapId)) notFound();
  const { supabase, user, profile } = await requireUser();
  const { data: map } = await supabase.from("maps").select("id, name, project_id").eq("id", mapId).maybeSingle();
  if (!map) notFound();
  const [{ data: project }, { data: me }, { data: memberRows }] = await Promise.all([
    supabase.from("projects").select("id, name, base_url, archived_at").eq("id", map.project_id).single(),
    supabase.from("project_members").select("role").eq("project_id", map.project_id).eq("user_id", user.id).maybeSingle(),
    supabase.from("project_members").select("user_id").eq("project_id", map.project_id),
  ]);
  if (!project) notFound();
  const ids = (memberRows ?? []).map((m) => m.user_id);
  const { data: profiles } = await supabase.from("profiles").select("id, email, display_name").in("id", ids);
  const members = Object.fromEntries((profiles ?? []).map((p) => [p.id, displayName(p)]));
  const content = await loadMapContent(supabase, mapId, { comments: true });
  const canEdit = me?.role !== "viewer" && !project.archived_at;

  return (
    <MapEditor
      map={map}
      project={{ id: project.id, name: project.name, base_url: project.base_url }}
      mode={canEdit ? "edit" : "view"}
      {...content}
      members={members}
      me={{ id: user.id, name: displayName(profile) }}
      siteUrl={env.siteUrl}
      initialScreen={typeof screenParam === "string" ? screenParam : undefined}
    />
  );
}
