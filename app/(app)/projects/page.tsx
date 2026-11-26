import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Archive, Globe, Layers } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { Badge } from "@/components/ui/primitives";
import { NewProjectButton } from "./new-project";
import { NoticeFromQuery } from "@/components/app/notice-from-query";
import { timeAgo } from "@/lib/format";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const { supabase, user } = await requireUser();
  const { data: rows } = await supabase
    .from("project_members")
    .select("role, projects(id, name, base_url, description, archived_at, updated_at, maps(count), project_members(count))")
    .eq("user_id", user.id);

  type P = { id: string; name: string; base_url: string | null; description: string | null; archived_at: string | null; updated_at: string; maps: { count: number }[]; project_members: { count: number }[] };
  const projects = (rows ?? [])
    .filter((r) => r.projects)
    .map((r) => ({ role: r.role, ...(r.projects as unknown as P) }))
    .sort((a, b) => Number(!!a.archived_at) - Number(!!b.archived_at) || b.updated_at.localeCompare(a.updated_at));

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Suspense>
        <NoticeFromQuery />
      </Suspense>
      <div className="mb-8 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.03em]">Projects</h1>
          <p className="mt-1 text-sm text-muted">One project per product. Each holds its maps, members and syncs.</p>
        </div>
        {projects.length ? <NewProjectButton /> : null}
      </div>

      {projects.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-border-strong px-6 py-20 text-center">
          <div className="mb-5 grid grid-cols-3 gap-1.5 opacity-70" aria-hidden>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span key={i} className={`h-9 w-7 rounded-md border border-border-strong ${i === 4 ? "bg-accent-soft border-accent" : "bg-surface"}`} />
            ))}
          </div>
          <h2 className="text-lg font-semibold tracking-[-0.02em]">Map your first product</h2>
          <p className="mt-1.5 max-w-sm text-sm text-muted">
            Create a project, then let your agent build the map from the repo, or crawl a running app.
          </p>
          <div className="mt-6">
            <NewProjectButton primary />
          </div>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <li key={p.id}>
              <Link href={`/projects/${p.id}`} aria-label={p.name} className="group flex h-full flex-col rounded-[var(--radius-card)] border border-border bg-surface p-5 transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-md">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-[15px] font-semibold text-text">{p.name.slice(0, 1).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em]">{p.name}</h2>
                    {p.base_url ? (
                      <p className="mt-0.5 flex items-center gap-1 truncate font-mono text-xs text-muted">
                        <Globe size={11} className="shrink-0" /> {p.base_url.replace(/^https?:\/\//, "")}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-xs text-subtle">No base URL</p>
                    )}
                  </div>
                  {p.archived_at ? (
                    <Badge><Archive size={11} /> Archived</Badge>
                  ) : p.role !== "owner" ? (
                    <Badge tone="accent">{p.role === "editor" ? "Editor" : "Viewer"}</Badge>
                  ) : null}
                </div>
                {p.description ? <p className="mt-3 line-clamp-2 text-sm text-muted">{p.description}</p> : null}
                <div className="mt-auto flex items-center gap-3 pt-5 text-xs text-muted">
                  <span className="inline-flex items-center gap-1"><Layers size={12} /> {p.maps[0]?.count ?? 0} {p.maps[0]?.count === 1 ? "map" : "maps"}</span>
                  <span>·</span>
                  <span>{p.project_members[0]?.count ?? 1} {p.project_members[0]?.count === 1 ? "member" : "members"}</span>
                  <span className="ml-auto">Updated {timeAgo(p.updated_at)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
