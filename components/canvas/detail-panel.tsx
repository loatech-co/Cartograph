"use client";
import { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, ExternalLink, Expand, MessageSquare, Pencil, Trash2, X } from "lucide-react";
import { clsx } from "clsx";
import type { ScreenRow } from "@/shared/types";
import { Badge, Button, Input, Select, Textarea } from "@/components/ui/primitives";
import { getBrowserClient } from "@/lib/supabase/client";
import { timeAgo } from "@/lib/format";
import { useConfirm } from "@/components/ui/confirm";
import { sectionColor } from "./sections";
import type { EditorMode } from "./types";

type Link = { id: string; label: string | null; kind: string; other: ScreenRow };
type Comment = { id: string; body: string; author_id: string | null; resolved_at: string | null; created_at: string };

export function DetailPanel(props: {
  screen: ScreenRow;
  image?: string;
  fullImage?: string;
  mode: EditorMode;
  incoming: Link[];
  outgoing: Link[];
  me?: { id: string; name: string };
  members: Record<string, string>;
  onClose: () => void;
  onJump: (id: string) => void;
  onOpenViewer: (which: "viewport" | "full") => void;
  onSave: (patch: Partial<Pick<ScreenRow, "title" | "section" | "state" | "does" | "notes" | "route" | "url">>) => void;
  onDelete: () => void;
  onCommentsChanged: (screenId: string, open: number) => void;
  /** Other screens on the map, for the keyboard way to draw an arrow (audit G7). */
  targets: { id: string; title: string; state: string | null }[];
  onAddArrow: (targetId: string) => void;
}) {
  const { screen, mode } = props;
  const [tab, setTab] = useState<"details" | "comments">("details");
  const editable = mode === "edit";
  const color = sectionColor(screen.section);

  return (
    <aside className="cg-enter absolute top-[68px] right-3 bottom-3 z-20 flex w-[380px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-lg" aria-label={`Details for ${screen.title}`}>
      <div className="flex items-start gap-2 border-b border-border px-4 pt-4 pb-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {color ? <Badge className="!px-1.5" ><span className="size-1.5 rounded-full" style={{ background: color.fg }} />{screen.section}</Badge> : null}
            {screen.status === "failed" ? <Badge tone="danger">{screen.error_code ?? "Failed"}</Badge> : null}
            {screen.status === "stale" ? <Badge tone="warning">Not in last sync</Badge> : null}
            {screen.capture?.redirected ? <Badge tone="warning">Redirected</Badge> : null}
          </div>
          <h2 className="mt-1.5 truncate text-[15px] font-semibold tracking-[-0.01em]">{screen.title}</h2>
          {screen.url || screen.route ? (
            <a
              href={screen.capture?.finalUrl ?? screen.url ?? undefined}
              target="_blank"
              rel="noreferrer"
              className={clsx("mt-0.5 flex items-center gap-1 truncate font-mono text-xs text-muted", screen.capture?.finalUrl || screen.url ? "hover:text-text" : "pointer-events-none")}
            >
              {screen.route ?? screen.url} {screen.capture?.finalUrl || screen.url ? <ExternalLink size={11} /> : null}
            </a>
          ) : null}
        </div>
        <button onClick={props.onClose} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label="Close details">
          <X size={16} />
        </button>
      </div>

      {mode !== "share" ? (
        <div className="flex gap-1 border-b border-border px-3" role="tablist">
          {(["details", "comments"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={clsx("-mb-px border-b-2 px-2 py-2 text-[13px] capitalize", tab === t ? "border-text font-medium" : "border-transparent text-muted hover:text-text")}>
              {t}
            </button>
          ))}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "details" ? (
          <Details {...props} canEdit={editable} />
        ) : (
          <Comments screenId={screen.id} mapId={screen.map_id} me={props.me} members={props.members} onChanged={(n) => props.onCommentsChanged(screen.id, n)} />
        )}
      </div>
    </aside>
  );
}

function Details(props: Parameters<typeof DetailPanel>[0] & { canEdit: boolean }) {
  const { screen, canEdit, image, fullImage } = props;
  // Opening a screen shows it; editing is a deliberate step (audit G15).
  const [editable, setEditable] = useState(false);
  const fromScreen = (s: ScreenRow) => ({ title: s.title, section: s.section ?? "", state: s.state ?? "", does: s.does ?? "", notes: s.notes ?? "" });
  const [draft, setDraft] = useState(() => fromScreen(screen));
  // Someone else edited this screen (EC6.4): take their values.
  const [seen, setSeen] = useState(screen);
  if (seen !== screen) {
    setSeen(screen);
    setDraft(fromScreen(screen));
  }
  const save = (field: keyof typeof draft) => {
    const value = draft[field].trim();
    const current = (screen[field] ?? "") as string;
    if (value === current) return;
    if (field === "title" && !value) {
      setDraft((d) => ({ ...d, title: screen.title }));
      return;
    }
    props.onSave({ [field]: value || null });
  };
  const cap = screen.capture;

  return (
    <div className="flex flex-col gap-5 p-4">
      <div>
        <div className="group relative overflow-hidden rounded-xl border border-border bg-surface-2">
          {image ? (
            <button onClick={() => props.onOpenViewer("viewport")} className="block w-full" aria-label="Open the capture full size">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt={`Capture of ${screen.title}`} className="max-h-[340px] w-full object-cover object-top" />
              <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-lg bg-text/85 px-2 py-1 text-[11px] font-medium text-bg opacity-0 transition-opacity group-hover:opacity-100 [@media(hover:none)]:opacity-100"><Expand size={11} /> Open</span>
            </button>
          ) : (
            <div className="flex h-32 items-center justify-center text-xs text-subtle">{screen.status === "failed" ? screen.error_message ?? "Capture failed" : "No capture yet"}</div>
          )}
        </div>
        <div className="mt-2 flex gap-2">
          <Button size="sm" disabled={!image} onClick={() => props.onOpenViewer("viewport")}>Screen</Button>
          <Button size="sm" disabled={!fullImage} title={fullImage ? undefined : "Full page wasn't captured"} onClick={() => props.onOpenViewer("full")}>Full page</Button>
        </div>
      </div>

      {canEdit ? (
        <div className="-mt-2 flex justify-end">
          <Button size="sm" variant={editable ? "primary" : "secondary"} onClick={() => setEditable(!editable)}>
            {editable ? <><Check size={13} /> Done</> : <><Pencil size={13} /> Edit</>}
          </Button>
        </div>
      ) : null}

      <Section label="What the user does here">
        {editable ? (
          <Textarea aria-label="What the user does here" value={draft.does} placeholder="Scans new matches and opens a car." onChange={(e) => setDraft({ ...draft, does: e.target.value })} onBlur={() => save("does")} className="min-h-20 text-[13px]" maxLength={4000} />
        ) : (
          <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-text">{screen.does || <span className="text-subtle">Not described yet.</span>}</p>
        )}
      </Section>

      {editable ? (
        <div className="grid grid-cols-2 gap-3">
          <Section label="Title" className="col-span-2">
            <Input aria-label="Title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} onBlur={() => save("title")} className="h-9 text-[13px]" maxLength={160} />
          </Section>
          <Section label="Section">
            <Input aria-label="Section" value={draft.section} placeholder="Tabs" onChange={(e) => setDraft({ ...draft, section: e.target.value })} onBlur={() => save("section")} className="h-9 text-[13px]" maxLength={60} />
          </Section>
          <Section label="State">
            <Input aria-label="State" value={draft.state} placeholder="Signed in" onChange={(e) => setDraft({ ...draft, state: e.target.value })} onBlur={() => save("state")} className="h-9 text-[13px]" maxLength={200} />
          </Section>
        </div>
      ) : screen.state ? (
        <Section label="State"><p className="text-[13px]">{screen.state}</p></Section>
      ) : null}

      <Flows title="Comes from" icon={ArrowDownLeft} links={props.incoming} onJump={props.onJump} />
      <Flows title="Goes to" icon={ArrowUpRight} links={props.outgoing} onJump={props.onJump} />
      {editable && props.targets.length ? (
        <Section label="Add an arrow">
          <Select
            aria-label={`Add an arrow from ${screen.title} to`}
            value=""
            onChange={(e) => {
              if (e.target.value) props.onAddArrow(e.target.value);
            }}
            className="h-9 text-[13px]"
          >
            <option value="">Goes to…</option>
            {props.targets.map((t) => (
              <option key={t.id} value={t.id}>{t.title}{t.state ? ` (${t.state})` : ""}</option>
            ))}
          </Select>
        </Section>
      ) : null}

      {props.mode !== "share" ? (
        <Section label="Notes">
          {editable ? (
            <Textarea aria-label="Notes" value={draft.notes} placeholder="Anything the team should know." onChange={(e) => setDraft({ ...draft, notes: e.target.value })} onBlur={() => save("notes")} className="min-h-16 text-[13px]" maxLength={8000} />
          ) : (
            <p className="text-[13px] whitespace-pre-wrap text-muted">{screen.notes || "No notes."}</p>
          )}
        </Section>
      ) : null}

      {cap ? (
        <Section label="Capture">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            {cap.width ? <><dt className="text-muted">Size</dt><dd>{cap.width} × {cap.height}{cap.fullHeight ? ` (full ${cap.fullHeight})` : ""}{cap.deviceScaleFactor ? ` @${cap.deviceScaleFactor}x` : ""}</dd></> : null}
            {cap.colorScheme ? <><dt className="text-muted">Theme</dt><dd className="capitalize">{cap.colorScheme}</dd></> : null}
            {cap.capturedAt ? <><dt className="text-muted">Captured</dt><dd>{timeAgo(cap.capturedAt)}</dd></> : null}
            {cap.finalUrl ? <><dt className="text-muted">Final URL</dt><dd className="truncate font-mono">{cap.finalUrl}</dd></> : null}
            {cap.pageTitle ? <><dt className="text-muted">Page title</dt><dd className="truncate">{cap.pageTitle}</dd></> : null}
            {screen.source_ref ? <><dt className="text-muted">Source</dt><dd className="truncate font-mono">{screen.source_ref}</dd></> : null}
          </dl>
          {cap.consoleErrors?.length ? (
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer text-warning">{cap.consoleErrors.length} console {cap.consoleErrors.length === 1 ? "error" : "errors"}</summary>
              <ul className="mt-1 space-y-1 font-mono text-[11px] text-muted">{cap.consoleErrors.map((e, i) => <li key={i} className="break-all">{e}</li>)}</ul>
            </details>
          ) : null}
        </Section>
      ) : null}

      {editable ? (
        <div className="border-t border-border pt-4">
          <Button size="sm" variant="ghost" className="text-danger hover:text-danger" onClick={props.onDelete}><Trash2 size={13} /> Delete screen</Button>
        </div>
      ) : null}
    </div>
  );
}

function Section({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <p className="mb-1.5 text-[11px] font-medium tracking-wide text-subtle uppercase">{label}</p>
      {children}
    </div>
  );
}

function Flows({ title, icon: Icon, links, onJump }: { title: string; icon: typeof ArrowUpRight; links: Link[]; onJump: (id: string) => void }) {
  if (!links.length) return null;
  return (
    <Section label={title}>
      <ul className="flex flex-col gap-1">
        {links.map((l) => (
          <li key={l.id}>
            <button onClick={() => onJump(l.other.id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-surface-2">
              <Icon size={13} className="shrink-0 text-subtle" />
              <span className="truncate font-medium">{l.other.title}</span>
              {l.label ? <span className="ml-auto truncate text-xs text-muted">{l.label}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Comments({ screenId, mapId, me, members, onChanged }: { screenId: string; mapId: string; me?: { id: string; name: string }; members: Record<string, string>; onChanged: (open: number) => void }) {
  const [items, setItems] = useState<Comment[] | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const supabase = getBrowserClient();

  useEffect(() => {
    let alive = true;
    supabase
      .from("comments")
      .select("id, body, author_id, resolved_at, created_at")
      .eq("screen_id", screenId)
      .order("created_at")
      .then(({ data }) => alive && setItems(data ?? []));
    return () => {
      alive = false;
    };
  }, [screenId, supabase]);

  const update = (next: Comment[]) => {
    setItems(next);
    onChanged(next.filter((c) => !c.resolved_at).length);
  };

  const send = async () => {
    const text = body.trim();
    if (!text) return;
    if (text.length > 4000) return setError("Keep comments under 4,000 characters.");
    if (!me) return;
    setSending(true);
    const { data, error: e } = await supabase.from("comments").insert({ screen_id: screenId, map_id: mapId, project_id: "00000000-0000-0000-0000-000000000000", author_id: me.id, body: text }).select("id, body, author_id, resolved_at, created_at").single();
    setSending(false);
    if (e || !data) return setError("Couldn't post the comment. Try again.");
    setBody("");
    setError(null);
    update([...(items ?? []), data]);
  };

  const [confirmUi, confirm] = useConfirm();
  const toggle = async (c: Comment) => {
    const resolved_at = c.resolved_at ? null : new Date().toISOString();
    const { error: e } = await supabase.from("comments").update({ resolved_at }).eq("id", c.id);
    if (e) return setError(c.resolved_at ? "Couldn't reopen the comment. Try again." : "Couldn't resolve the comment. Try again.");
    setError(null);
    update((items ?? []).map((x) => (x.id === c.id ? { ...x, resolved_at } : x)));
  };
  const remove = async (c: Comment) => {
    if (!(await confirm({ title: "Delete this comment?", body: "It's removed for everyone. This can't be undone.", confirm: "Delete comment", danger: true }))) return;
    const { error: e } = await supabase.from("comments").delete().eq("id", c.id);
    if (e) return setError("Couldn't delete the comment. Try again.");
    setError(null);
    update((items ?? []).filter((x) => x.id !== c.id));
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-3 p-4">
        {items === null ? (
          <div className="space-y-2"><div className="cg-skeleton h-12 rounded-lg" /><div className="cg-skeleton h-12 rounded-lg" /></div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center py-10 text-center text-sm text-muted"><MessageSquare size={18} className="mb-2 text-subtle" />No comments on this screen yet.</div>
        ) : (
          items.map((c) => (
            <div key={c.id} className={clsx("rounded-xl border border-border p-3", c.resolved_at && "opacity-60")}>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-medium">{c.author_id ? members[c.author_id] ?? "Former member" : "Former member"}</span>
                <span className="text-subtle">{timeAgo(c.created_at)}</span>
                <div className="ml-auto flex gap-0.5">
                  <button onClick={() => toggle(c)} className="rounded p-1 text-muted hover:bg-surface-2 hover:text-text" aria-label={c.resolved_at ? "Reopen comment" : "Resolve comment"} title={c.resolved_at ? "Reopen" : "Resolve"}><Check size={13} /></button>
                  {c.author_id === me?.id ? <button onClick={() => remove(c)} className="rounded p-1 text-muted hover:bg-surface-2 hover:text-danger" aria-label="Delete comment"><Trash2 size={13} /></button> : null}
                </div>
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed whitespace-pre-wrap">{c.body}</p>
            </div>
          ))
        )}
      </div>
      {confirmUi}
      <div className="sticky bottom-0 border-t border-border bg-surface p-3">
        <Textarea
          aria-label="New comment"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
          }}
          placeholder="Leave a comment…"
          className="min-h-16 text-[13px]"
        />
        {error ? <p role="alert" className="mt-1 text-xs text-danger">{error}</p> : null}
        <div className="mt-2 flex items-center justify-between">
          <span className="text-[11px] text-subtle">⌘ Enter to send</span>
          <Button size="sm" variant="primary" loading={sending} disabled={!body.trim()} onClick={send}>Comment</Button>
        </div>
      </div>
    </div>
  );
}
