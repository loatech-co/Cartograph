import type { Metadata } from "next";
import { loadProject } from "@/lib/project";
import { MapGrid } from "./map-grid";
import type { CaptureInfo } from "@/shared/types";

export async function generateMetadata({ params }: PageProps<"/projects/[projectId]">): Promise<Metadata> {
  const { projectId } = await params;
  const { project } = await loadProject(projectId);
  return { title: project.name };
}

export default async function ProjectPage({ params, searchParams }: PageProps<"/projects/[projectId]">) {
  const { projectId } = await params;
  const isNew = typeof (await searchParams).new === "string";
  const { supabase, canEdit, project } = await loadProject(projectId);
  const { data: maps } = await supabase
    .from("maps")
    .select("id, name, source, last_synced_at, updated_at, screens(count)")
    .eq("project_id", projectId)
    .order("updated_at", { ascending: false });

  // A few thumbnails per map for the preview mosaic.
  const previews: Record<string, string[]> = {};
  const paths: string[] = [];
  for (const m of maps ?? []) {
    const { data: shots } = await supabase.from("screens").select("capture").eq("map_id", m.id).not("capture", "is", null).order("y", { ascending: true, nullsFirst: false }).limit(3);
    previews[m.id] = (shots ?? []).map((s) => (s.capture as CaptureInfo | null)?.viewport).filter((p): p is string => !!p);
    paths.push(...previews[m.id]);
  }
  const signed: Record<string, string> = {};
  if (paths.length) {
    const { data } = await supabase.storage.from("captures").createSignedUrls(paths, 3600);
    for (const d of data ?? []) if (d.path && d.signedUrl) signed[d.path] = d.signedUrl;
  }

  return (
    <MapGrid
      projectId={projectId}
      projectName={project.name}
      canEdit={canEdit}
      isNew={isNew}
      maps={(maps ?? []).map((m) => ({
        id: m.id,
        name: m.name,
        source: m.source,
        lastSyncedAt: m.last_synced_at,
        updatedAt: m.updated_at,
        screens: (m.screens as unknown as { count: number }[])[0]?.count ?? 0,
        previews: previews[m.id].map((p) => signed[p]).filter(Boolean),
      }))}
    />
  );
}
