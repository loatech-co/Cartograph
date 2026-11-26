import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadProject } from "@/lib/project";
import { ProjectSettings } from "./project-settings";

export const metadata: Metadata = { title: "Project settings" };

export default async function SettingsPage({ params }: PageProps<"/projects/[projectId]/settings">) {
  const { projectId } = await params;
  const { project, isOwner } = await loadProject(projectId);
  if (!isOwner) notFound();
  return <ProjectSettings project={{ id: project.id, name: project.name, baseUrl: project.base_url, description: project.description, archived: !!project.archived_at }} />;
}
