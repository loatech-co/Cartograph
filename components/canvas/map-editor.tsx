"use client";
import "@xyflow/react/dist/style.css";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  getNodesBounds,
  type Connection,
  type OnNodeDrag,
} from "@xyflow/react";
import { ArrowLeft, Download, GitBranch, History, LayoutGrid, List, Plus, Redo2, Search, Share2, Undo2, Workflow } from "lucide-react";
import { clsx } from "clsx";
import type { ConnectionKind, ConnectionRow, ScreenRow } from "@/shared/types";
import { getBrowserClient } from "@/lib/supabase/client";
import { autoLayout, type Direction } from "@/lib/layout";
import { Button, Kbd } from "@/components/ui/primitives";
import { LogoMark } from "@/components/brand/logo";
import { useToast } from "@/components/ui/toast";
import { renameMap } from "@/app/(app)/actions";
import { ScreenNode } from "./screen-node";
import { ActionEdge } from "./action-edge";
import { EditorContext } from "./editor-context";
import { DetailPanel } from "./detail-panel";
import { Viewer } from "./viewer";
import { AddScreenDialog, EdgeDialog, SaveBanner, ShareDialog, VersionsPanel, type NewScreen } from "./panels";
import { exportCsv, exportJson, exportPng, exportSitemapXml } from "./export";
import { useHistory, useSaver } from "./use-saver";
import { sectionColor } from "./sections";
import type { ActionEdge as ActionEdgeT, EditorMode, ScreenNode as ScreenNodeT } from "./types";

const nodeTypes = { screen: ScreenNode };
const signedMap = (data: { path: string | null; signedUrl: string | null }[]) =>
  Object.fromEntries(data.filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string]));
const edgeTypes = { action: ActionEdge };
const FILLED_BY_TRIGGER = "00000000-0000-0000-0000-000000000000";

export type EditorProps = {
  map: { id: string; name: string; project_id: string };
  project: { id: string; name: string; base_url: string | null };
  mode: EditorMode;
  screens: ScreenRow[];
  connections: ConnectionRow[];
  urls: Record<string, string>;
  comments: Record<string, number>;
  members: Record<string, string>;
  me?: { id: string; name: string };
  siteUrl: string;
  shareToken?: string;
  /** ?screen=<id> opens that screen (audit G26). */
  initialScreen?: string;
};

export function MapEditor(props: EditorProps) {
  return (
    <ReactFlowProvider>
      <Editor {...props} />
    </ReactFlowProvider>
  );
}

function Editor(props: EditorProps) {
  const { map, project, siteUrl } = props;
  const supabase = getBrowserClient();
  const toast = useToast();
  const flow = useReactFlow<ScreenNodeT, ActionEdgeT>();
  const saver = useSaver({ onRejected: (m) => toast({ message: `A change couldn't be saved (${m.slice(0, 80)}). Reload to see what was kept.`, tone: "danger" }) });
  const history = useHistory();

  const [isNarrow, setNarrow] = useState(false);
  const [view, setView] = useState<"canvas" | "list">("canvas");
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const set = () => {
      setNarrow(mq.matches);
      if (mq.matches) setView("list");
    };
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);
  // EC5.9: phones get a view-only canvas; the list is the main surface there.
  const mode: EditorMode = props.mode === "edit" && isNarrow ? "view" : props.mode;
  const canEdit = mode === "edit";

  const [screens, setScreens] = useState(() => new Map(props.screens.map((s) => [s.id, s])));
  const [connections, setConnections] = useState(() => new Map(props.connections.map((c) => [c.id, c])));
  const [urls, setUrls] = useState(props.urls);
  const [comments, setComments] = useState(props.comments);
  const [name, setName] = useState(map.name);
  const [selectedId, setSelectedId] = useState<string | null>(() => (props.initialScreen && props.screens.some((s) => s.id === props.initialScreen) ? props.initialScreen : null));
  const [panel, setPanel] = useState<"detail" | "versions" | null>(() => (props.initialScreen && props.screens.some((s) => s.id === props.initialScreen) ? "detail" : null));
  const [viewer, setViewer] = useState<{ index: number; which: "viewport" | "full" } | null>(null);
  const [query, setQuery] = useState("");
  const [matchIndex, setMatchIndex] = useState(0);
  const [hiddenSections, setHiddenSections] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [edgeOpen, setEdgeOpen] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const dragging = useRef(new Set<string>());
  const dragStart = useRef(new Map<string, { x: number; y: number }>());


  // Keep the open screen in the URL so it can be linked and survives reload (audit G26).
  useEffect(() => {
    const url = new URL(window.location.href);
    const open = panel === "detail" && selectedId ? selectedId : null;
    if (open) url.searchParams.set("screen", open);
    else url.searchParams.delete("screen");
    if (url.toString() !== window.location.href) window.history.replaceState(null, "", url);
  }, [panel, selectedId]);

  // ── derived ──────────────────────────────────────────────
  const screenList = useMemo(() => [...screens.values()], [screens]);
  const ordered = useMemo(() => [...screenList].sort((a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0)), [screenList]);
  const sections = useMemo(() => [...new Set(screenList.map((s) => s.section).filter((s): s is string => !!s))].sort(), [screenList]);
  const q = query.trim().toLowerCase();
  const matches = useMemo(
    () => (q ? new Set(screenList.filter((s) => [s.title, s.route, s.url, s.state, s.section, s.key].some((v) => v?.toLowerCase().includes(q))).map((s) => s.id)) : null),
    [q, screenList],
  );
  const urlFor = useCallback((s: ScreenRow, which: "viewport" | "full") => {
    const p = which === "full" ? s.capture?.full : s.capture?.viewport;
    return p ? urls[p] : undefined;
  }, [urls]);

  const toNode = useCallback(
    (s: ScreenRow, prev?: ScreenNodeT): ScreenNodeT => ({
      id: s.id,
      type: "screen",
      position: prev && dragging.current.has(s.id) ? prev.position : { x: s.x ?? 0, y: s.y ?? 0 },
      data: { screen: s, image: s.capture?.viewport ? urls[s.capture.viewport] : undefined, comments: comments[s.id] ?? 0, dimmed: matches ? !matches.has(s.id) : false, highlighted: matches?.has(s.id) ?? false },
      hidden: s.section ? hiddenSections.has(s.section) : false,
      selected: prev?.selected,
      draggable: canEdit,
      connectable: canEdit,
      deletable: canEdit,
      ariaLabel: s.title,
    }),
    [urls, comments, matches, hiddenSections, canEdit],
  );

  const [nodes, setNodes, onNodesChangeBase] = useNodesState<ScreenNodeT>([]);
  useEffect(() => {
    setNodes((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]));
      return screenList.map((s) => toNode(s, byId.get(s.id)));
    });
  }, [screenList, toNode, setNodes]);

  const edges: ActionEdgeT[] = useMemo(
    () =>
      [...connections.values()]
        .filter((c) => screens.has(c.source_id) && screens.has(c.target_id))
        .map((c) => ({
          id: c.id,
          source: c.source_id,
          target: c.target_id,
          type: "action",
          data: { label: c.label, kind: c.kind },
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: "var(--edge)" },
          deletable: canEdit,
          selected: edgeOpen === c.id,
        })),
    [connections, screens, canEdit, edgeOpen],
  );

  // ── persistence helpers ──────────────────────────────────
  const savePositions = useCallback(
    (pos: Map<string, { x: number; y: number }>) => {
      setScreens((prev) => {
        const next = new Map(prev);
        for (const [id, p] of pos) {
          const s = next.get(id);
          if (s) next.set(id, { ...s, x: p.x, y: p.y });
        }
        return next;
      });
      for (const [id, p] of pos) saver.enqueue(`pos:${id}`, async () => await supabase.from("screens").update({ x: p.x, y: p.y }).eq("id", id));
    },
    [saver, supabase],
  );

  const applyPatch = useCallback(
    (id: string, patch: Partial<ScreenRow>) => {
      setScreens((prev) => (prev.has(id) ? new Map(prev).set(id, { ...prev.get(id)!, ...patch }) : prev));
      const fields = Object.keys(patch).sort().join(",");
      saver.enqueue(`screen:${id}:${fields}`, async () => await supabase.from("screens").update(patch as never).eq("id", id));
    },
    [saver, supabase],
  );
  const patchScreen = useCallback(
    (id: string, patch: Partial<ScreenRow>) => {
      const before = screens.get(id);
      if (!before) return;
      applyPatch(id, patch);
      const old = Object.fromEntries(Object.keys(patch).map((k) => [k, before[k as keyof ScreenRow]])) as Partial<ScreenRow>;
      history.push({ label: "Edit screen", undo: () => applyPatch(id, old), redo: () => applyPatch(id, patch) });
    },
    [screens, applyPatch, history],
  );

  const insertConnections = useCallback(
    (rows: ConnectionRow[]) => {
      setConnections((prev) => {
        const next = new Map(prev);
        for (const r of rows) next.set(r.id, r);
        return next;
      });
      for (const r of rows)
        saver.enqueue(`conn+:${r.id}`, async () => {
          const res = await supabase.from("connections").insert({ id: r.id, map_id: map.id, project_id: FILLED_BY_TRIGGER, source_id: r.source_id, target_id: r.target_id, label: r.label, kind: r.kind });
          if (res.error?.code === "23505") return { error: null }; // already there (EC5.4)
          return res;
        });
    },
    [saver, supabase, map.id],
  );
  const removeConnections = useCallback(
    (ids: string[]) => {
      setConnections((prev) => {
        const next = new Map(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
      if (ids.length) saver.enqueue(`conn-:${ids.join(",")}`, async () => await supabase.from("connections").delete().in("id", ids));
    },
    [saver, supabase],
  );
  const insertScreens = useCallback(
    (rows: ScreenRow[]) => {
      setScreens((prev) => {
        const next = new Map(prev);
        for (const r of rows) next.set(r.id, r);
        return next;
      });
      saver.enqueue(`screen+:${rows.map((r) => r.id).join(",")}`, async () =>
        await supabase.from("screens").upsert(
          rows.map(({ created_at: _c, updated_at: _u, ...r }) => ({ ...r, capture: r.capture as never })),
          { onConflict: "id" },
        ),
      );
    },
    [saver, supabase],
  );
  const removeScreens = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids);
      setScreens((prev) => {
        const next = new Map(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
      // Connections cascade in the database (EC5.5); mirror that locally.
      setConnections((prev) => new Map([...prev].filter(([, c]) => !idSet.has(c.source_id) && !idSet.has(c.target_id))));
      if (ids.length) saver.enqueue(`screen-:${ids.join(",")}`, async () => await supabase.from("screens").delete().in("id", ids));
      if (selectedId && idSet.has(selectedId)) {
        setSelectedId(null);
        setPanel(null);
      }
    },
    [saver, supabase, selectedId],
  );

  // ── realtime (EC4.3) ─────────────────────────────────────
  useEffect(() => {
    if (props.mode === "share") return;
    const channel = supabase
      .channel(`map:${map.id}`)
      .on("postgres_changes", { event: "*", schema: "cartograph", table: "screens", filter: `map_id=eq.${map.id}` }, async (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as { id: string }).id;
          setScreens((prev) => {
            if (!prev.has(id)) return prev;
            const next = new Map(prev);
            next.delete(id);
            return next;
          });
          return;
        }
        const row = payload.new as ScreenRow;
        if (dragging.current.has(row.id)) return;
        setScreens((prev) => new Map(prev).set(row.id, row));
        const paths = [row.capture?.viewport, row.capture?.full].filter((p): p is string => !!p);
        const missing = paths.filter((p) => !urls[p]);
        if (missing.length) {
          const { data } = await supabase.storage.from("captures").createSignedUrls(missing, 3600);
          if (data) setUrls((u) => ({ ...u, ...signedMap(data) }));
        }
      })
      .on("postgres_changes", { event: "*", schema: "cartograph", table: "connections", filter: `map_id=eq.${map.id}` }, (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as { id: string }).id;
          setConnections((prev) => {
            if (!prev.has(id)) return prev;
            const next = new Map(prev);
            next.delete(id);
            return next;
          });
        } else {
          const row = payload.new as ConnectionRow;
          setConnections((prev) => new Map(prev).set(row.id, row));
        }
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
    // urls intentionally read at event time only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.id, props.mode, supabase]);

  const refreshImage = useCallback(
    async (screenId: string) => {
      const s = screens.get(screenId);
      const paths = [s?.capture?.viewport, s?.capture?.full].filter((p): p is string => !!p);
      if (!paths.length) return false;
      if (props.mode === "share") {
        const res = await fetch(`/api/share/${props.shareToken}/urls`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ paths }) }).catch(() => null);
        if (!res?.ok) return false;
        const { urls: fresh } = (await res.json()) as { urls: Record<string, string> };
        setUrls((u) => ({ ...u, ...fresh }));
        return true;
      }
      const { data } = await supabase.storage.from("captures").createSignedUrls(paths, 3600);
      if (!data?.length) return false;
      setUrls((u) => ({ ...u, ...signedMap(data) }));
      return true;
    },
    [screens, supabase, props.mode, props.shareToken],
  );

  // Start at the top of the map, below the toolbars, at a zoom where cards and labels read (audit G3, G14).
  const measured = useNodesInitialized();
  const didFit = useRef(false);
  useEffect(() => {
    if (!measured || didFit.current || view !== "canvas") return;
    const visible = flow.getNodes().filter((n) => !n.hidden);
    if (!visible.length) return;
    didFit.current = true;
    if (props.initialScreen) return; // focusScreen handles deep links
    const b = getNodesBounds(visible);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const fit = Math.min((w - 80) / b.width, (h - 170) / b.height, 1);
    const zoom = Math.max(fit, 0.4);
    const x = w / 2 - (b.x + b.width / 2) * zoom;
    const y = fit >= 0.4 ? (h - b.height * zoom) / 2 + 24 : 88 - b.y * zoom;
    void flow.setViewport({ x, y, zoom });
  }, [measured, flow, view, props.initialScreen]);

  // ── canvas events ────────────────────────────────────────
  const onNodeDragStart: OnNodeDrag<ScreenNodeT> = useCallback((_, __, dragged) => {
    dragStart.current = new Map(dragged.map((n) => [n.id, { ...n.position }]));
    for (const n of dragged) dragging.current.add(n.id);
  }, []);
  const onNodeDragStop: OnNodeDrag<ScreenNodeT> = useCallback(
    (_, __, dragged) => {
      const after = new Map(dragged.map((n) => [n.id, { x: Math.round(n.position.x), y: Math.round(n.position.y) }]));
      const before = new Map(dragStart.current);
      for (const n of dragged) dragging.current.delete(n.id);
      const moved = [...after].some(([id, p]) => before.get(id)?.x !== p.x || before.get(id)?.y !== p.y);
      if (!moved) return;
      savePositions(after);
      history.push({ label: "Move", undo: () => savePositions(before), redo: () => savePositions(after) });
    },
    [savePositions, history],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      if (!canEdit || !c.source || !c.target) return;
      if (c.source === c.target) {
        toast({ message: "Draw the arrow to another screen. Loops are only for redirects.", tone: "neutral" });
        return;
      }
      const dup = [...connections.values()].some((x) => x.source_id === c.source && x.target_id === c.target && !x.label);
      if (dup) {
        toast({ message: "That arrow already exists." });
        return;
      }
      const row: ConnectionRow = { id: crypto.randomUUID(), map_id: map.id, source_id: c.source, target_id: c.target, label: null, kind: "navigate" };
      insertConnections([row]);
      history.push({ label: "Connect", undo: () => removeConnections([row.id]), redo: () => insertConnections([row]) });
      setEdgeOpen(row.id);
    },
    [canEdit, connections, map.id, insertConnections, removeConnections, history, toast],
  );

  const deleteSelection = useCallback(
    (nodeIds: string[], edgeIds: string[]) => {
      if (!canEdit || (!nodeIds.length && !edgeIds.length)) return;
      const idSet = new Set(nodeIds);
      const goneScreens = nodeIds.map((id) => screens.get(id)).filter((s): s is ScreenRow => !!s);
      const goneConns = [...connections.values()].filter((c) => edgeIds.includes(c.id) || idSet.has(c.source_id) || idSet.has(c.target_id));
      if (goneScreens.length) removeScreens(nodeIds);
      const onlyEdges = goneConns.filter((c) => !idSet.has(c.source_id) && !idSet.has(c.target_id)).map((c) => c.id);
      if (onlyEdges.length) removeConnections(onlyEdges);
      const label = goneScreens.length ? `Deleted ${goneScreens.length === 1 ? "1 screen" : `${goneScreens.length} screens`}` : "Deleted arrow";
      const op = {
        label,
        undo: () => {
          if (goneScreens.length) insertScreens(goneScreens);
          insertConnections(goneConns);
        },
        redo: () => deleteSilently(),
      };
      const deleteSilently = () => {
        if (goneScreens.length) removeScreens(goneScreens.map((s) => s.id));
        if (onlyEdges.length) removeConnections(onlyEdges);
      };
      history.push(op);
      toast({ message: label + ".", action: { label: "Undo", onClick: () => history.undo() } });
    },
    [canEdit, screens, connections, removeScreens, removeConnections, insertScreens, insertConnections, history, toast],
  );

  const applyLayout = useCallback(
    (dir: Direction) => {
      const before = new Map(screenList.map((s) => [s.id, { x: s.x ?? 0, y: s.y ?? 0 }]));
      const visible = screenList.filter((s) => !(s.section && hiddenSections.has(s.section)));
      const pos = autoLayout(
        visible.map((s) => ({ id: s.id, aspect: s.capture?.width && s.capture?.height ? s.capture.height / s.capture.width : null })),
        [...connections.values()].filter((c) => c.kind !== "back").map((c) => ({ source: c.source_id, target: c.target_id })),
        dir,
      );
      savePositions(pos);
      history.push({ label: "Layout", undo: () => savePositions(before), redo: () => savePositions(pos) });
      setLayoutOpen(false);
      requestAnimationFrame(() => flow.fitView({ padding: 0.15, duration: 300 }));
    },
    [screenList, connections, hiddenSections, savePositions, history, flow],
  );

  const focusScreen = useCallback(
    (id: string, open = true) => {
      const n = flow.getNode(id);
      if (n && view === "canvas") {
        const w = n.measured?.width ?? 220;
        const h = n.measured?.height ?? 300;
        flow.setCenter(n.position.x + w / 2 + (open ? 160 : 0), n.position.y + h / 2, { zoom: Math.max(flow.getZoom(), 0.9), duration: 350 });
      }
      setSelectedId(id);
      if (open) setPanel("detail");
      setNodes((ns) => ns.map((x) => ({ ...x, selected: x.id === id })));
    },
    [flow, view, setNodes],
  );

  const addScreen = useCallback(
    (v: NewScreen) => {
      const center = flow.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
      const row: ScreenRow = {
        id: crypto.randomUUID(),
        map_id: map.id,
        project_id: map.project_id,
        key: `manual-${crypto.randomUUID().slice(0, 8)}`,
        title: v.title.trim(),
        route: v.route.trim() || null,
        url: v.url.trim() || null,
        state: null,
        section: v.section.trim() || null,
        does: v.does.trim() || null,
        notes: null,
        source_ref: null,
        status: "manual",
        error_code: null,
        error_message: null,
        x: Math.round(center.x - 110),
        y: Math.round(center.y - 150),
        capture: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      insertScreens([row]);
      history.push({ label: "Add screen", undo: () => removeScreens([row.id]), redo: () => insertScreens([row]) });
      setTimeout(() => focusScreen(row.id), 50);
    },
    [flow, map.id, map.project_id, insertScreens, removeScreens, history, focusScreen],
  );

  // ── keyboard ─────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.closest("input, textarea, select, [contenteditable=true]");
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      if (viewer) return;
      if (typing) {
        if (e.key === "Escape") (t as HTMLElement).blur();
        return;
      }
      if (e.key === "Enter") {
        const id = (t.closest(".react-flow__node") as HTMLElement | null)?.dataset.id;
        if (id) {
          e.preventDefault();
          setSelectedId(id);
          setPanel("detail");
          return;
        }
      }
      if (mod && e.key.toLowerCase() === "z" && canEdit) {
        e.preventDefault();
        const op = e.shiftKey ? history.redo() : history.undo();
        if (op) toast({ message: `${e.shiftKey ? "Redid" : "Undid"}: ${op.label.toLowerCase()}` });
      } else if (e.key === "Escape") {
        setPanel(null);
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canEdit, history, toast, viewer]);

  const selected = selectedId ? screens.get(selectedId) : undefined;
  const links = useMemo(() => {
    if (!selected) return { incoming: [], outgoing: [] };
    const all = [...connections.values()];
    return {
      incoming: all.filter((c) => c.target_id === selected.id && screens.has(c.source_id)).map((c) => ({ id: c.id, label: c.label, kind: c.kind, other: screens.get(c.source_id)! })),
      outgoing: all.filter((c) => c.source_id === selected.id && screens.has(c.target_id)).map((c) => ({ id: c.id, label: c.label, kind: c.kind, other: screens.get(c.target_id)! })),
    };
  }, [selected, connections, screens]);

  const edgeRow = edgeOpen ? connections.get(edgeOpen) : undefined;
  const loginHref = `/login?next=${encodeURIComponent(`/maps/${map.id}`)}`;
  const ctx = useMemo(() => ({ mode, refreshImage, openEdge: (id: string) => setEdgeOpen(id) }), [mode, refreshImage]);

  const doExport = async (kind: "png" | "json" | "csv" | "xml") => {
    setExportOpen(false);
    const list = ordered;
    const conns = [...connections.values()];
    try {
      if (kind === "json") exportJson(name, list, conns);
      if (kind === "csv") exportCsv(name, list, conns);
      if (kind === "xml") {
        const n = exportSitemapXml(name, list, project.base_url);
        toast({ message: n ? `Sitemap with ${n} URLs downloaded.` : "No screen has an absolute URL, so the sitemap is empty." });
      }
      if (kind === "png") {
        const el = document.querySelector<HTMLElement>(".react-flow__viewport");
        if (!el || !nodes.length) return;
        toast({ message: "Rendering PNG…" });
        const { capped } = await exportPng(name, nodes.filter((n) => !n.hidden), el);
        if (capped) toast({ message: "The map is large, so the PNG was scaled down to 8,000 px." });
      }
    } catch {
      toast({ message: "Export failed. Try again, or export JSON instead.", tone: "danger" });
    }
  };

  return (
    <EditorContext.Provider value={ctx}>
      <div className="relative h-dvh w-full overflow-hidden bg-canvas">
        {/* ── top bar ── */}
        <div className="absolute top-3 right-3 left-3 z-30 flex items-center gap-2">
          <div className="flex min-w-0 items-center gap-1 rounded-xl border border-border bg-surface p-1 shadow-md">
            {props.mode === "share" ? (
              <Link href="/" className="rounded-lg p-1 hover:bg-surface-2" aria-label="Made with Cartograph">
                <LogoMark size={22} />
              </Link>
            ) : null}
            {props.mode !== "share" ? (
              <Link href={`/projects/${project.id}`} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label={`Back to ${project.name}`}>
                <ArrowLeft size={16} />
              </Link>
            ) : null}
            <div className="min-w-0 px-1.5">
              <p className="truncate text-[11px] leading-tight text-muted">{project.name}</p>
              {canEdit ? (
                <input
                  aria-label="Map name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={async () => {
                    const clean = name.trim() || "Untitled map";
                    setName(clean);
                    if (clean !== map.name) {
                      const r = await renameMap(map.id, clean);
                      if (!r.ok) toast({ message: r.error, tone: "danger" });
                    }
                  }}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  className="-mx-1 w-[min(220px,40vw)] truncate rounded-md bg-transparent px-1 text-sm leading-tight font-semibold hover:bg-surface-2 focus:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
              ) : (
                <p className="truncate text-sm leading-tight font-semibold">{name}</p>
              )}
            </div>
            <SaveDot status={saver.status} />
          </div>

          <div className="mx-auto flex items-center gap-1 rounded-xl border border-border bg-surface p-1 shadow-md">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-subtle" />
              <input
                ref={searchRef}
                type="search"
                aria-label="Search screens"
                placeholder="Search screens…"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setMatchIndex(0); }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && matches?.size) {
                    const list = ordered.filter((s) => matches.has(s.id));
                    const next = (matchIndex + (e.shiftKey ? -1 : 1) + list.length) % list.length;
                    const i = e.shiftKey || matchIndex >= list.length ? next : matchIndex;
                    focusScreen(list[i].id);
                    setMatchIndex((i + 1) % list.length);
                  }
                  if (e.key === "Escape") { setQuery(""); (e.target as HTMLInputElement).blur(); }
                }}
                className="h-8 w-[min(220px,38vw)] rounded-lg bg-surface-2 pr-10 pl-8 text-[13px] placeholder:text-subtle focus:ring-2 focus:ring-accent/25 focus:outline-none"
              />
              <span className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 sm:block"><Kbd>⌘K</Kbd></span>
            </div>
            {q ? <span className="px-1 text-xs whitespace-nowrap text-muted tabular-nums" aria-live="polite">{matches?.size ? `${matches.size} found · Enter` : "No matches"}</span> : null}
            <div className="mx-0.5 h-5 w-px bg-border" />
            <div className="flex rounded-lg bg-surface-2 p-0.5" role="radiogroup" aria-label="View">
              {([["canvas", LayoutGrid, "Canvas"], ["list", List, "List"]] as const).map(([v, Icon, label]) => (
                <button key={v} role="radio" aria-checked={view === v} aria-label={label} onClick={() => setView(v)} className={clsx("flex items-center gap-1 rounded-md px-2 py-1 text-xs", view === v ? "bg-surface font-medium text-text shadow-sm" : "text-muted hover:text-text")}>
                  <Icon size={13} /> <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-border bg-surface p-1 shadow-md">
            {canEdit ? (
              <>
                <IconBtn label="Undo (⌘Z)" disabled={!history.canUndo} onClick={() => history.undo()}><Undo2 size={15} /></IconBtn>
                <IconBtn label="Redo (⇧⌘Z)" disabled={!history.canRedo} onClick={() => history.redo()}><Redo2 size={15} /></IconBtn>
                <div className="mx-0.5 h-5 w-px bg-border" />
                <IconBtn label="Add screen" text="Add" onClick={() => setAdding(true)}><Plus size={15} /></IconBtn>
                <div className="relative">
                  <IconBtn label="Auto layout" text="Layout" onClick={() => setLayoutOpen(!layoutOpen)} expanded={layoutOpen}><Workflow size={15} /></IconBtn>
                  {layoutOpen ? (
                    <Menu onClose={() => setLayoutOpen(false)}>
                      <MenuBtn onClick={() => applyLayout("TB")}><GitBranch size={14} className="rotate-180" /> Tree (top to bottom)</MenuBtn>
                      <MenuBtn onClick={() => applyLayout("LR")}><Workflow size={14} /> Flow (left to right)</MenuBtn>
                    </Menu>
                  ) : null}
                </div>
              </>
            ) : null}
            {props.mode !== "share" ? <IconBtn label="Versions" text="Versions" expanded={panel === "versions"} onClick={() => setPanel(panel === "versions" ? null : "versions")}><History size={15} /></IconBtn> : null}
            <div className="relative">
              <IconBtn label="Export" text="Export" expanded={exportOpen} onClick={() => setExportOpen(!exportOpen)}><Download size={15} /></IconBtn>
              {exportOpen ? (
                <Menu onClose={() => setExportOpen(false)}>
                  <MenuBtn onClick={() => doExport("png")}>Image (PNG)</MenuBtn>
                  <MenuBtn onClick={() => doExport("json")}>Map data (JSON)</MenuBtn>
                  <MenuBtn onClick={() => doExport("csv")}>Screens (CSV)</MenuBtn>
                  <MenuBtn onClick={() => doExport("xml")}>Sitemap (XML)</MenuBtn>
                </Menu>
              ) : null}
            </div>
            {canEdit ? (
              <Button size="sm" variant="primary" className="ml-1" onClick={() => setSharing(true)}><Share2 size={13} /> Share</Button>
            ) : null}
          </div>
        </div>

        {props.mode === "edit" && isNarrow ? (
          <div className="absolute top-16 right-3 left-3 z-30 rounded-xl bg-surface-2 px-3 py-2 text-center text-xs text-muted shadow-sm" role="status">
            View only on small screens. Open this map on a computer to edit it.
          </div>
        ) : null}
        <SaveBanner status={saver.status} pending={saver.pending} onRetry={() => void saver.retry()} loginHref={loginHref} />

        {/* ── canvas ── */}
        <div className={clsx("absolute inset-0", view !== "canvas" && "invisible")}>
          <ReactFlow<ScreenNodeT, ActionEdgeT>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChangeBase}
            onNodeDragStart={onNodeDragStart}
            onNodeDragStop={onNodeDragStop}
            onConnect={onConnect}
            onDelete={({ nodes: n, edges: e }) => deleteSelection(n.map((x) => x.id), e.map((x) => x.id))}
            onNodeClick={(_, n) => { setSelectedId(n.id); setPanel("detail"); }}
            onNodeDoubleClick={(_, n) => { const i = ordered.findIndex((s) => s.id === n.id); if (i >= 0) setViewer({ index: i, which: "viewport" }); }}
            onEdgeClick={(_, e) => setEdgeOpen(e.id)}
            onPaneClick={() => { setPanel((p) => (p === "detail" ? null : p)); setSelectedId(null); }}
            connectionMode={ConnectionMode.Loose}
            connectionRadius={36}
            nodesDraggable={canEdit}
            nodesConnectable={canEdit}
            elementsSelectable
            deleteKeyCode={canEdit ? ["Backspace", "Delete"] : null}
            multiSelectionKeyCode={["Shift", "Meta"]}
            selectionOnDrag={false}
            panOnScroll
            zoomOnPinch
            minZoom={0.05}
            maxZoom={2.5}
            onlyRenderVisibleElements={nodes.length > 150}
            proOptions={{ hideAttribution: true }}
            defaultEdgeOptions={{ type: "action" }}
            connectionLineStyle={{ stroke: "var(--accent)", strokeWidth: 1.5 }}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="var(--canvas-dot)" />
            <Controls position="bottom-left" showInteractive={false} />
            {!isNarrow ? <MiniMap position="bottom-right" pannable zoomable nodeBorderRadius={6} nodeColor={(n) => sectionColor((n.data as ScreenNodeT["data"]).screen.section)?.fg ?? "var(--border-strong)"} /> : null}
            {sections.length ? (
              <Panel position="bottom-center">
                <div className="flex max-w-[70vw] flex-wrap items-center justify-center gap-1 rounded-xl border border-border bg-surface p-1 shadow-md" role="group" aria-label="Show or hide sections">
                  <span className="px-2 text-[11px] font-medium text-subtle">Show</span>
                  {sections.map((s) => {
                    const c = sectionColor(s)!;
                    const hidden = hiddenSections.has(s);
                    return (
                      <button
                        key={s}
                        aria-pressed={!hidden}
                        onClick={() => setHiddenSections((prev) => { const next = new Set(prev); if (next.has(s)) next.delete(s); else next.add(s); return next; })}
                        className={clsx("flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition-opacity", hidden ? "text-subtle line-through opacity-60" : "text-text hover:bg-surface-2")}
                        title={hidden ? `Show ${s}` : `Hide ${s}`}
                      >
                        <span className="size-2 rounded-full" style={{ background: c.fg }} /> {s}
                      </button>
                    );
                  })}
                </div>
              </Panel>
            ) : null}
          </ReactFlow>
          {screenList.length === 0 ? <EmptyCanvas mode={mode} onAdd={() => setAdding(true)} projectName={project.name} /> : null}
        </div>

        {view === "list" ? <ListView screens={ordered} urlFor={urlFor} comments={comments} matches={matches} panelOpen={!!panel} empty={<EmptyCanvas mode={mode} onAdd={() => setAdding(true)} projectName={project.name} />} onOpen={(id) => { setSelectedId(id); setPanel("detail"); }} /> : null}

        {/* ── side panels ── */}
        {panel === "detail" && selected ? (
          <DetailPanel
            key={selected.id}
            screen={selected}
            image={urlFor(selected, "viewport")}
            fullImage={urlFor(selected, "full")}
            mode={mode}
            incoming={links.incoming}
            outgoing={links.outgoing}
            me={props.me}
            members={props.members}
            onClose={() => { setPanel(null); setSelectedId(null); }}
            onJump={(id) => focusScreen(id)}
            onOpenViewer={(which) => { const i = ordered.findIndex((s) => s.id === selected.id); setViewer({ index: Math.max(0, i), which }); }}
            onSave={(patch) => patchScreen(selected.id, patch)}
            onDelete={() => deleteSelection([selected.id], [])}
            onCommentsChanged={(id, n) => setComments((c) => ({ ...c, [id]: n }))}
            targets={ordered.filter((s) => s.id !== selected.id).map((s) => ({ id: s.id, title: s.title, state: s.state }))}
            onAddArrow={(targetId) => onConnect({ source: selected.id, target: targetId, sourceHandle: null, targetHandle: null })}
          />
        ) : null}
        {panel === "versions" ? (
          <VersionsPanel mapId={map.id} canEdit={canEdit} members={props.members} onClose={() => setPanel(null)} onRestored={() => window.location.reload()} />
        ) : null}

        {viewer ? (
          <Viewer screens={ordered} index={viewer.index} which={viewer.which} urlFor={urlFor} onIndex={(i) => setViewer({ ...viewer, index: i })} onWhich={(w) => setViewer({ ...viewer, which: w })} onClose={() => setViewer(null)} />
        ) : null}

        <AddScreenDialog open={adding} onClose={() => setAdding(false)} onAdd={addScreen} sections={sections} />
        {canEdit ? <ShareDialog open={sharing} onClose={() => setSharing(false)} mapId={map.id} siteUrl={siteUrl} /> : null}
        {edgeRow ? (
          <EdgeDialog
            open
            readOnly={!canEdit}
            initial={{ label: edgeRow.label, kind: edgeRow.kind }}
            fromTitle={screens.get(edgeRow.source_id)?.title ?? ""}
            toTitle={screens.get(edgeRow.target_id)?.title ?? ""}
            onClose={() => setEdgeOpen(null)}
            onDelete={() => { deleteSelection([], [edgeRow.id]); setEdgeOpen(null); }}
            onSave={(v) => {
              const before = { label: edgeRow.label, kind: edgeRow.kind };
              const apply = (val: { label: string | null; kind: ConnectionKind }) => {
                setConnections((prev) => new Map(prev).set(edgeRow.id, { ...prev.get(edgeRow.id)!, ...val }));
                saver.enqueue(`conn~:${edgeRow.id}`, async () => {
                  const res = await supabase.from("connections").update(val).eq("id", edgeRow.id);
                  if (res.error?.code === "23505") {
                    toast({ message: "Another arrow between these screens already has that label.", tone: "danger" });
                    setConnections((prev) => new Map(prev).set(edgeRow.id, { ...prev.get(edgeRow.id)!, ...before }));
                    return { error: null };
                  }
                  return res;
                });
              };
              apply(v);
              history.push({ label: "Edit arrow", undo: () => apply(before), redo: () => apply(v) });
              setEdgeOpen(null);
            }}
          />
        ) : null}
      </div>
    </EditorContext.Provider>
  );
}

function SaveDot({ status }: { status: string }) {
  const label = status === "saving" ? "Saving…" : status === "offline" ? "Offline" : status === "error" ? "Some changes didn't save" : status === "auth" ? "Sign in to save" : status === "saved" ? "All changes saved" : "";
  if (!label) return null;
  return (
    <span className="mr-1.5 ml-1 flex items-center" title={label} aria-live="polite">
      <span className={clsx("size-1.5 rounded-full", status === "saving" ? "animate-pulse bg-accent" : status === "saved" ? "bg-success" : status === "error" || status === "auth" ? "bg-danger" : "bg-warning")} />
      <span className="sr-only">{label}</span>
    </span>
  );
}

function IconBtn({ label, text, onClick, children, disabled, expanded }: { label: string; text?: string; onClick: () => void; children: React.ReactNode; disabled?: boolean; expanded?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-label={label} title={label} aria-expanded={expanded} className={clsx("flex items-center gap-1.5 rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text disabled:opacity-30 disabled:hover:bg-transparent", text && "xl:pr-2", expanded && "bg-surface-2 text-text")}>
      {children}
      {text ? <span className="hidden text-xs font-medium xl:inline">{text}</span> : null}
    </button>
  );
}

function Menu({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.parentElement?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", h);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", h);
    };
  }, [onClose]);
  return (
    <div ref={ref} role="menu" className="cg-enter absolute top-full right-0 z-40 mt-2 w-52 rounded-xl border border-border bg-surface p-1 shadow-lg">
      {children}
    </div>
  );
}
function MenuBtn({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button role="menuitem" onClick={onClick} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] hover:bg-surface-2">
      {children}
    </button>
  );
}

function EmptyCanvas({ mode, onAdd, projectName }: { mode: EditorMode; onAdd: () => void; projectName: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
      <div className="pointer-events-auto max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-md">
        <h2 className="text-base font-semibold tracking-[-0.01em]">{mode === "share" ? "No screens on this map yet" : "No screens yet"}</h2>
        {mode === "share" ? (
          <p className="mt-1.5 text-sm text-muted">Check back once its owner has filled it in.</p>
        ) : (
          <>
            <p className="mt-1.5 text-sm text-muted">Ask your agent to map the app, and screens show up here as they&apos;re captured. You can also add one by hand.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link href={`/docs/mcp?project=${encodeURIComponent(projectName)}`} className="inline-flex h-9 items-center rounded-[10px] bg-text px-3.5 text-sm font-medium text-bg hover:opacity-90">Connect an agent</Link>
              {mode === "edit" ? <Button variant="secondary" onClick={onAdd}><Plus size={14} /> Add a screen</Button> : null}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ListView({ screens, urlFor, comments, matches, onOpen, panelOpen, empty }: { screens: ScreenRow[]; urlFor: (s: ScreenRow, w: "viewport" | "full") => string | undefined; comments: Record<string, number>; matches: Set<string> | null; onOpen: (id: string) => void; panelOpen: boolean; empty: React.ReactNode }) {
  if (!screens.length) return <div className="absolute inset-0 bg-bg">{empty}</div>;
  const groups = new Map<string, ScreenRow[]>();
  for (const s of screens) {
    if (matches && !matches.has(s.id)) continue;
    const k = s.section ?? "No section";
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  return (
    <div className={clsx("absolute inset-0 overflow-y-auto bg-bg px-4 pt-20 pb-10 sm:px-8", panelOpen && "sm:pr-[400px]")}>
      <div className="mx-auto max-w-5xl space-y-8">
        {[...groups].map(([section, list]) => (
          <section key={section}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              {sectionColor(section === "No section" ? null : section) ? <span className="size-2 rounded-full" style={{ background: sectionColor(section)!.fg }} /> : null}
              {section} <span className="font-normal text-muted">{list.length}</span>
            </h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {list.map((s) => (
                <li key={s.id}>
                  <button onClick={() => onOpen(s.id)} className="w-full overflow-hidden rounded-xl border border-border bg-surface text-left hover:border-border-strong hover:shadow-md">
                    <div className="aspect-[9/12] overflow-hidden bg-surface-2">
                      {urlFor(s, "viewport") ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={urlFor(s, "viewport")} alt="" loading="lazy" className="h-full w-full object-cover object-top" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[11px] text-subtle">{s.status === "failed" ? "Capture failed" : "No capture"}</div>
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="truncate text-[13px] font-medium">{s.title}</p>
                      <p className="truncate font-mono text-[11px] text-muted">{s.route ?? s.url ?? "—"}{comments[s.id] ? ` · ${comments[s.id]} comments` : ""}</p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {groups.size === 0 ? <p className="py-20 text-center text-sm text-muted">No screens match your search. Clear it to see all {screens.length}.</p> : null}
      </div>
    </div>
  );
}
