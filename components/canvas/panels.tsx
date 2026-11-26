"use client";
import { useEffect, useState, useTransition } from "react";
import { History, Link2, X } from "lucide-react";
import { Badge, Button, Field, Input, Notice, Select, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { CopyField } from "@/components/ui/copy-field";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm";
import { getBrowserClient } from "@/lib/supabase/client";
import { formatDate, timeAgo } from "@/lib/format";
import { createShareLink, restoreMapVersion, revokeShareLink, saveVersion } from "@/app/(app)/actions";
import type { ConnectionKind } from "@/shared/types";

type Version = { id: string; label: string | null; source: string; auto: boolean; screen_count: number; connection_count: number; created_at: string; created_by: string | null };

export function VersionsPanel({ mapId, canEdit, members, onClose, onRestored }: { mapId: string; canEdit: boolean; members: Record<string, string>; onClose: () => void; onRestored: () => void }) {
  const [items, setItems] = useState<Version[] | null>(null);
  const [label, setLabel] = useState("");
  const [busy, start] = useTransition();
  const [confirm, setConfirm] = useState<Version | null>(null);
  const toast = useToast();
  const load = () =>
    getBrowserClient()
      .from("map_versions")
      .select("id, label, source, auto, screen_count, connection_count, created_at, created_by")
      .eq("map_id", mapId)
      .order("created_at", { ascending: false })
      .limit(100)
      .then(({ data }) => setItems(data ?? []));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapId]);

  return (
    <aside className="cg-enter absolute top-[68px] right-3 bottom-3 z-20 flex w-[340px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-lg" aria-label="Versions">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <History size={15} className="text-muted" />
        <h2 className="flex-1 text-sm font-semibold">Versions</h2>
        <button onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label="Close versions"><X size={16} /></button>
      </div>
      {canEdit ? (
        <form
          className="flex gap-2 border-b border-border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await saveVersion(mapId, label);
              toast({ message: r.ok ? "Version saved." : r.error, tone: r.ok ? "success" : "danger" });
              if (r.ok) { setLabel(""); void load(); }
            });
          }}
        >
          <Input aria-label="Version name" placeholder="Name this version…" value={label} onChange={(e) => setLabel(e.target.value)} className="h-8 text-[13px]" maxLength={120} />
          <Button size="sm" variant="primary" type="submit" loading={busy}>Save</Button>
        </form>
      ) : null}
      <ul className="min-h-0 flex-1 overflow-y-auto p-2">
        {items === null ? (
          <li className="space-y-2 p-2"><div className="cg-skeleton h-10 rounded-lg" /><div className="cg-skeleton h-10 rounded-lg" /></li>
        ) : items.length === 0 ? (
          <li className="p-6 text-center text-sm text-muted">No versions yet. Every sync saves one, and you can save your own.</li>
        ) : (
          items.map((v) => (
            <li key={v.id} className="group flex items-start gap-2 rounded-lg px-2 py-2 hover:bg-surface-2">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-[13px] font-medium">
                  {v.label ?? "Untitled version"} {!v.auto ? <Badge tone="accent">Saved</Badge> : null}
                </p>
                <p className="mt-0.5 text-xs text-muted" title={formatDate(v.created_at)}>
                  {timeAgo(v.created_at)} · {v.created_by ? members[v.created_by] ?? "Former member" : "System"} · {v.screen_count} screens
                </p>
              </div>
              {canEdit ? (
                <Button size="sm" variant="ghost" className="opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100" onClick={() => setConfirm(v)}>Restore</Button>
              ) : null}
            </li>
          ))
        )}
      </ul>
      <Dialog open={!!confirm} onClose={() => setConfirm(null)} title="Restore this version?" description="The map goes back to how it was. What you have now is saved as a version first, so you can undo this." size="sm">
        <div className="mt-1 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={() =>
              start(async () => {
                const r = await restoreMapVersion(mapId, confirm!.id);
                toast({ message: r.ok ? r.message ?? "Restored." : r.error, tone: r.ok ? "success" : "danger" });
                setConfirm(null);
                if (r.ok) { onRestored(); void load(); }
              })
            }
          >
            Restore
          </Button>
        </div>
      </Dialog>
    </aside>
  );
}

type Share = { id: string; token: string; expires_at: string | null; revoked_at: string | null; created_at: string };

export function ShareDialog({ open, onClose, mapId, siteUrl }: { open: boolean; onClose: () => void; mapId: string; siteUrl: string }) {
  const [links, setLinks] = useState<Share[]>([]);
  const [days, setDays] = useState("0");
  const [busy, start] = useTransition();
  const toast = useToast();
  const [confirmUi, confirm] = useConfirm();
  const load = () =>
    getBrowserClient()
      .from("share_links")
      .select("id, token, expires_at, revoked_at, created_at")
      .eq("map_id", mapId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .then(({ data }) => setLinks((data ?? []).filter((l) => !l.expires_at || new Date(l.expires_at) > new Date())));
  useEffect(() => {
    if (open) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mapId]);
  return (
    <Dialog open={open} onClose={onClose} title="Share a view-only link" description="Anyone with the link sees this map and its captures. They don't see comments, notes or who's in the project.">
      <div className="flex flex-col gap-4">
        <div className="flex gap-2">
          <Select aria-label="Link expires" value={days} onChange={(e) => setDays(e.target.value)} className="h-9 text-[13px]">
            <option value="0">Never expires</option>
            <option value="1">Expires in 1 day</option>
            <option value="7">Expires in 7 days</option>
            <option value="30">Expires in 30 days</option>
          </Select>
          <Button
            variant="primary"
            loading={busy}
            onClick={() =>
              start(async () => {
                const r = await createShareLink(mapId, Number(days) || null);
                if (!r.ok) toast({ message: r.error, tone: "danger" });
                void load();
              })
            }
          >
            <Link2 size={14} /> Create link
          </Button>
        </div>
        {links.length ? (
          <ul className="flex flex-col gap-3">
            {links.map((l) => (
              <li key={l.id} className="flex flex-col gap-1.5">
                <CopyField value={`${siteUrl}/share/${l.token}`} label="Share link" />
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Created {timeAgo(l.created_at)}{l.expires_at ? ` · expires ${formatDate(l.expires_at)}` : ""}</span>
                  <button className="text-danger hover:underline" onClick={async () => { if (!(await confirm({ title: "Revoke this link?", body: "Anyone who opens it sees “This link no longer works”.", confirm: "Revoke link", danger: true }))) return; start(async () => { const r = await revokeShareLink(mapId, l.id); if (!r.ok) toast({ message: r.error, tone: "danger" }); void load(); }); }}>Revoke</button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-muted">No active links.</p>
        )}
      </div>
      {confirmUi}
    </Dialog>
  );
}

export type NewScreen = { title: string; route: string; url: string; section: string; does: string };

export function AddScreenDialog({ open, onClose, onAdd, sections }: { open: boolean; onClose: () => void; onAdd: (s: NewScreen) => void; sections: string[] }) {
  // The Dialog only renders its children while open, so the form starts empty every time.
  return (
    <Dialog open={open} onClose={onClose} title="Add a screen" description="For screens that aren't built yet or that the capture can't reach. Your agent can capture it later if it has a route.">
      <AddScreenForm onClose={onClose} onAdd={onAdd} sections={sections} />
    </Dialog>
  );
}

function AddScreenForm({ onClose, onAdd, sections }: { onClose: () => void; onAdd: (s: NewScreen) => void; sections: string[] }) {
  const [v, setV] = useState<NewScreen>({ title: "", route: "", url: "", section: "", does: "" });
  const [err, setErr] = useState<string | null>(null);
  return (
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!v.title.trim()) return setErr("Give the screen a title.");
          onAdd(v);
          onClose();
        }}
        noValidate
      >
        <Field label="Title" htmlFor="ns-title" error={err}>
          <Input id="ns-title" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} maxLength={160} autoFocus aria-invalid={!!err} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Route (optional)" htmlFor="ns-route"><Input id="ns-route" value={v.route} placeholder="e.g. /settings" onChange={(e) => setV({ ...v, route: e.target.value })} className="font-mono text-xs" /></Field>
          <Field label="Section (optional)" htmlFor="ns-section">
            <Input id="ns-section" list="ns-sections" value={v.section} onChange={(e) => setV({ ...v, section: e.target.value })} maxLength={60} />
            <datalist id="ns-sections">{sections.map((s) => <option key={s} value={s} />)}</datalist>
          </Field>
        </div>
        <Field label="What the user does here (optional)" htmlFor="ns-does"><Textarea id="ns-does" value={v.does} onChange={(e) => setV({ ...v, does: e.target.value })} className="min-h-16 text-[13px]" /></Field>
        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">Add screen</Button>
        </div>
      </form>
  );
}

type EdgeProps = { open: boolean; initial: { label: string | null; kind: ConnectionKind }; onClose: () => void; onSave: (v: { label: string | null; kind: ConnectionKind }) => void; onDelete: () => void; readOnly: boolean; fromTitle: string; toTitle: string };

export function EdgeDialog(props: EdgeProps) {
  const { open, initial, onClose, readOnly, fromTitle, toTitle } = props;
  return (
    <Dialog open={open} onClose={onClose} title={readOnly ? initial.label || "Arrow" : "Edit arrow"} description={<>{fromTitle} → {toTitle}</>} size="sm">
      {readOnly ? <p className="text-sm text-muted capitalize">{initial.kind}</p> : <EdgeForm {...props} />}
    </Dialog>
  );
}

function EdgeForm({ initial, onClose, onSave, onDelete }: EdgeProps) {
  const [label, setLabel] = useState(initial.label ?? "");
  const [kind, setKind] = useState<ConnectionKind>(initial.kind);
  return (
    <>
      {(
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); onSave({ label: label.trim() || null, kind }); }}>
          <Field label="What the user does" htmlFor="edge-label" hint="Short, like “Tap Save” or “Signs in”.">
            <Input id="edge-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} autoFocus />
          </Field>
          <Field label="Kind" htmlFor="edge-kind">
            <Select id="edge-kind" value={kind} onChange={(e) => setKind(e.target.value as ConnectionKind)}>
              <option value="navigate">Navigate</option>
              <option value="modal">Opens a modal</option>
              <option value="back">Goes back</option>
              <option value="redirect">Redirect</option>
            </Select>
          </Field>
          <div className="mt-2 flex items-center gap-2">
            <Button type="button" variant="ghost" className="mr-auto text-danger hover:text-danger" onClick={onDelete}>Delete</Button>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary">Save</Button>
          </div>
        </form>
      )}
    </>
  );
}

export function SaveBanner({ status, pending, onRetry, loginHref }: { status: string; pending: number; onRetry: () => void; loginHref: string }) {
  if (status === "offline")
    return <div className="absolute top-16 left-1/2 z-30 -translate-x-1/2"><Notice tone="warning" action={<Button size="sm" onClick={onRetry}>Retry</Button>}>You&apos;re offline. {pending} {pending === 1 ? "change" : "changes"} will save when you&apos;re back.</Notice></div>;
  if (status === "auth")
    return <div className="absolute top-16 left-1/2 z-30 -translate-x-1/2"><Notice tone="warning" action={<a href={loginHref} target="_blank" rel="noreferrer" className="rounded-lg bg-text px-3 py-1.5 text-xs font-medium text-bg">Sign in</a>}>Your session ended. Sign in again in a new tab; {pending} unsaved {pending === 1 ? "change is" : "changes are"} kept here.</Notice></div>;
  return null;
}
