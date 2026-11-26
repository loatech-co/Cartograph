"use client";
import { submitWith } from "@/components/ui/submit";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, MoreHorizontal, Pencil, Plus, Terminal, Trash2 } from "lucide-react";
import { Badge, Button, Field, Input } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { createMap, deleteMap, duplicateMap, renameMap, type ActionResult } from "../../actions";
import { timeAgo, plural } from "@/lib/format";

type MapCard = { id: string; name: string; source: string; lastSyncedAt: string | null; updatedAt: string; screens: number; previews: string[] };

const sourceLabel: Record<string, string> = { repo: "From repo", crawl: "Crawled", file: "From file", manual: "Manual" };

export function MapGrid({ projectId, projectName, canEdit, maps, isNew }: { projectId: string; projectName: string; canEdit: boolean; maps: MapCard[]; isNew?: boolean }) {
  const [creating, setCreating] = useState(false);
  const [state, action, pending] = useActionState<ActionResult<{ id: string }> | undefined, FormData>(createMap.bind(null, projectId), undefined);

  return (
    <>
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-sm font-medium text-muted">{plural(maps.length, "map")}</h2>
        {canEdit ? (
          <Button size="sm" variant="secondary" onClick={() => setCreating(true)}>
            <Plus size={14} /> New map
          </Button>
        ) : null}
      </div>
      {isNew && maps.length === 1 && maps[0].screens === 0 ? (
        <div className="mb-5 rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent-text" role="status">
          {projectName} is ready. We added a first map called “{maps[0].name}”. Fill it from your repo with an agent, or open it and add screens by hand.
        </div>
      ) : null}
      {maps.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-strong px-6 py-14 text-center">
          <p className="text-sm font-medium">This project has no maps</p>
          <p className="mt-1 text-[13px] text-muted">{canEdit ? "Create one, or let your agent create it when it maps your app." : "Maps your teammates create show up here."}</p>
          {canEdit ? <Button className="mt-4" variant="primary" onClick={() => setCreating(true)}><Plus size={14} /> New map</Button> : null}
        </div>
      ) : null}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {maps.map((m) => (
          <MapItem key={m.id} map={m} canEdit={canEdit} />
        ))}
      </ul>
      {maps.length > 0 && maps.every((m) => m.screens === 0) ? <AgentHint projectName={projectName} /> : null}

      <Dialog open={creating} onClose={() => setCreating(false)} title="New map" description="A blank canvas in this project. Your agent can fill it, or you can add screens by hand.">
        <form onSubmit={submitWith(action)} id="new-map" className="flex flex-col gap-4">
          <Field label="Name" htmlFor="map-name" error={state && !state.ok ? state.error : null}>
            <Input id="map-name" name="name" placeholder="Onboarding flow" maxLength={80} autoFocus />
          </Field>
        </form>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
          <Button variant="primary" type="submit" form="new-map" loading={pending}>Create map</Button>
        </div>
      </Dialog>
    </>
  );
}

function MapItem({ map, canEdit }: { map: MapCard; canEdit: boolean }) {
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [name, setName] = useState(map.name);
  const [busy, start] = useTransition();
  const router = useRouter();
  const toast = useToast();

  const act = (fn: () => Promise<ActionResult<unknown>>, after?: (r: ActionResult<unknown>) => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast({ message: r.error, tone: "danger" });
      else {
        if (r.message) toast({ message: r.message, tone: "success" });
        after?.(r);
        router.refresh();
      }
    });

  return (
    <li className="group relative">
      <Link href={`/maps/${map.id}`} className="block overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-md">
        <div className="relative flex h-40 items-end justify-center gap-2 overflow-hidden bg-canvas px-4 pt-5 [background-image:radial-gradient(var(--canvas-dot)_1px,transparent_1px)] [background-size:16px_16px]">
          {map.previews.length ? (
            map.previews.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={src} alt="" loading="lazy" className="w-[28%] rounded-t-lg border border-b-0 border-border object-cover object-top shadow-sm" style={{ height: i === 1 ? "100%" : "86%" }} />
            ))
          ) : (
            <div className="mb-auto flex h-full flex-col items-center justify-center text-xs text-subtle">No screens yet</div>
          )}
        </div>
        <div className="flex items-center gap-2 border-t border-border px-4 py-3">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-semibold">{map.name}</h3>
            <p className="mt-0.5 text-xs text-muted">
              {plural(map.screens, "screen")} · {map.lastSyncedAt ? `Synced ${timeAgo(map.lastSyncedAt)}` : `Edited ${timeAgo(map.updatedAt)}`}
            </p>
          </div>
          <Badge>{sourceLabel[map.source] ?? map.source}</Badge>
        </div>
      </Link>
      {canEdit ? (
        <div className="absolute top-2 right-2">
          <button
            aria-label={`Options for ${map.name}`}
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
            onBlur={(e) => {
              if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) setMenu(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setMenu(false);
            }}
            className="rounded-lg border border-border bg-surface p-1.5 text-muted opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 hover:text-text aria-expanded:opacity-100"
          >
            <MoreHorizontal size={15} />
          </button>
          {menu ? (
            <div role="menu" onKeyDown={(e) => e.key === "Escape" && setMenu(false)} onMouseLeave={() => setMenu(false)} className="cg-enter absolute right-0 z-10 mt-1 w-44 rounded-xl border border-border bg-surface p-1 shadow-lg">
              <MenuItem icon={Pencil} label="Rename" onClick={() => { setMenu(false); setRenaming(true); }} />
              <MenuItem icon={Copy} label="Duplicate" onClick={() => { setMenu(false); act(() => duplicateMap(map.id)); }} />
              <MenuItem icon={Trash2} label="Delete" danger onClick={() => { setMenu(false); setConfirmDelete(true); }} />
            </div>
          ) : null}
        </div>
      ) : null}

      <Dialog open={renaming} onClose={() => setRenaming(false)} title="Rename map" size="sm">
        <Input aria-label="Map name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setRenaming(false)}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={() => act(() => renameMap(map.id, name), () => setRenaming(false))}>Save</Button>
        </div>
      </Dialog>
      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title={`Delete “${map.name}”?`} description="Its screens, arrows, comments, versions and share links go too. This can't be undone." size="sm">
        <div className="mt-1 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button variant="danger" loading={busy} onClick={() => act(() => deleteMap(map.id), () => setConfirmDelete(false))}>Delete map</Button>
        </div>
      </Dialog>
    </li>
  );
}

function MenuItem({ icon: Icon, label, onClick, danger }: { icon: typeof Pencil; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button role="menuitem" onClick={onClick} className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2 ${danger ? "text-danger" : ""}`}>
      <Icon size={14} className={danger ? "" : "text-muted"} /> {label}
    </button>
  );
}

function AgentHint({ projectName }: { projectName: string }) {
  return (
    <div className="mt-8 rounded-2xl border border-border bg-surface-2 p-6">
      <div className="flex items-center gap-2 text-sm font-semibold"><Terminal size={15} className="text-accent" /> Fill this map from your repo</div>
      <p className="mt-2 text-sm text-muted">Connect your coding agent once, then ask it to map the app. Screens and arrows show up here as they&apos;re captured.</p>
      <Link href={`/docs/mcp?project=${encodeURIComponent(projectName)}`} className="mt-4 inline-flex h-9 items-center rounded-[10px] bg-text px-3.5 text-sm font-medium text-bg hover:opacity-90">Connect an agent</Link>
    </div>
  );
}
