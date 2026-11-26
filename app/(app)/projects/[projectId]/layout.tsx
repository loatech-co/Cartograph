import Link from "next/link";
import { ChevronRight, Archive } from "lucide-react";
import { loadProject } from "@/lib/project";
import { ProjectTabs } from "./tabs";
import { Notice } from "@/components/ui/primitives";

export default async function ProjectLayout({ children, params }: LayoutProps<"/projects/[projectId]">) {
  const { projectId } = await params;
  const { project, role } = await loadProject(projectId);
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6">
      <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1 text-sm text-muted">
        <Link href="/projects" className="hover:text-text">Projects</Link>
        <ChevronRight size={14} className="text-subtle" />
        <span className="truncate text-text">{project.name}</span>
      </nav>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-[-0.03em]">{project.name}</h1>
        {project.base_url ? (
          <a href={project.base_url} target="_blank" rel="noreferrer" className="mb-1 font-mono text-xs text-muted hover:text-text">
            {project.base_url.replace(/^https?:\/\//, "")}
          </a>
        ) : null}
      </div>
      <ProjectTabs projectId={projectId} isOwner={role === "owner"} />
      {project.archived_at ? (
        <div className="mb-6">
          <Notice tone="warning" title="This project is archived">
            <span className="inline-flex items-center gap-1"><Archive size={12} /> It&apos;s read-only. {role === "owner" ? "Restore it in Settings to edit again." : "Ask an owner to restore it."}</span>
          </Notice>
        </div>
      ) : null}
      {children}
    </div>
  );
}
