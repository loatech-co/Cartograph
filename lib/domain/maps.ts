import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { CartographError } from "@/shared/errors";
import type { ConnectionInput, MapSnapshot, MapSource, ScreenInput, ScreenRow } from "@/shared/types";
import type { Json } from "@/lib/database.types";
import { getAdminClient } from "@/lib/supabase/admin";
import { placeNewNodes } from "@/lib/layout";

const LOCK_MS = 10 * 60 * 1000;
/** project_id on map children is set by the fill_project_from_map trigger; this only satisfies the type. */
const FILLED_BY_TRIGGER = "00000000-0000-0000-0000-000000000000";
const MAX_AUTO_VERSIONS = 100;

const admin = () => getAdminClient();

function must<T>(res: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> {
  if (res.error) throw res.error;
  if (res.data === null || res.data === undefined) throw new CartographError("NOT_FOUND");
  return res.data as NonNullable<T>;
}

function maybe<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
  if (res.error) throw res.error;
  return res.data;
}

export async function getMapContent(mapId: string) {
  const [screens, connections] = await Promise.all([
    admin().from("screens").select("*").eq("map_id", mapId).order("created_at"),
    admin().from("connections").select("id, map_id, source_id, target_id, label, kind").eq("map_id", mapId),
  ]);
  return { screens: must(screens) as unknown as ScreenRow[], connections: must(connections) };
}

/** Take the map's sync lock (EC10.14) and open a run. */
export async function beginSync(userId: string, mapId: string, source: MapSource) {
  const now = new Date();
  const until = new Date(now.getTime() + LOCK_MS).toISOString();
  const { data } = await admin()
    .from("maps")
    .update({ sync_lock_until: until, sync_lock_by: userId })
    .eq("id", mapId)
    .or(`sync_lock_until.is.null,sync_lock_until.lt.${now.toISOString()},sync_lock_by.eq.${userId}`)
    .select("id");
  if (!data?.length) throw new CartographError("SYNC_IN_PROGRESS");
  const run = must(await admin().from("sync_runs").insert({ map_id: mapId, project_id: FILLED_BY_TRIGGER, source, created_by: userId }).select("id").single());
  return { runId: run.id, lockedUntil: until };
}

async function releaseLock(mapId: string) {
  await admin().from("maps").update({ sync_lock_until: null, sync_lock_by: null }).eq("id", mapId);
}

/** Folder per screen key, so uploads can happen before the screen row exists. */
const keyFolder = (key: string) => createHash("sha1").update(key).digest("hex").slice(0, 16);

export async function requestUploads(projectId: string, mapId: string, files: { key: string; kind: "viewport" | "full"; contentType: "image/png" | "image/jpeg" | "image/webp" }[]) {
  const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;
  return Promise.all(
    files.map(async (f) => {
      // New object per capture: versions keep their images (EC8.1).
      const path = `${projectId}/${mapId}/${keyFolder(f.key)}/${randomUUID()}-${f.kind}.${ext[f.contentType]}`;
      const { data, error } = await admin().storage.from("captures").createSignedUploadUrl(path);
      if (error || !data) throw new CartographError("UPLOAD_FAILED", { details: error?.message });
      return { key: f.key, kind: f.kind, path, signedUrl: data.signedUrl, token: data.token };
    }),
  );
}

function checkCapturePaths(projectId: string, mapId: string, screens: ScreenInput[]) {
  const prefix = `${projectId}/${mapId}/`;
  for (const s of screens) {
    for (const p of [s.capture?.viewport, s.capture?.full]) {
      if (p && !p.startsWith(prefix)) throw new CartographError("VALIDATION_FAILED", { message: `Capture path for "${s.key}" is outside this map.` });
    }
  }
}

/**
 * Upsert screens by key and connections by (from, to, label). Keeps user positions, places new
 * screens beside the drawing, marks missing screens stale or deletes them with prune (EC10.13).
 */
export async function applyContent(args: {
  userId: string;
  projectId: string;
  mapId: string;
  screens: ScreenInput[];
  connections: ConnectionInput[];
  prune?: boolean;
  markMissingStale?: boolean;
}) {
  const { projectId, mapId } = args;
  checkCapturePaths(projectId, mapId, args.screens);
  const keys = new Set(args.screens.map((s) => s.key));
  if (keys.size !== args.screens.length) throw new CartographError("VALIDATION_FAILED", { message: "Two screens share the same key." });

  const existing = (await getMapContent(mapId)).screens;
  const byKey = new Map(existing.map((s) => [s.key, s]));

  const rows = args.screens.map((s) => {
    const prev = byKey.get(s.key);
    return {
      map_id: mapId,
      project_id: projectId,
      key: s.key,
      title: s.title,
      route: s.route ?? null,
      url: s.url ?? null,
      state: s.state ?? null,
      section: s.section ?? null,
      does: s.does ?? prev?.does ?? null,
      notes: s.notes ?? prev?.notes ?? null,
      source_ref: s.source_ref ?? null,
      status: s.status ?? (s.capture?.viewport ? "ok" : prev?.capture ? prev.status : "pending"),
      error_code: s.error_code ?? null,
      error_message: s.error_message ?? null,
      capture: (s.capture ?? prev?.capture ?? null) as Json,
      x: prev?.x ?? null,
      y: prev?.y ?? null,
    };
  });
  const saved = rows.length
    ? (must(await admin().from("screens").upsert(rows, { onConflict: "map_id,key" }).select("*")) as unknown as ScreenRow[])
    : [];

  const all = new Map<string, ScreenRow>(existing.map((s) => [s.key, s]));
  for (const s of saved) all.set(s.key, s);

  // Connections
  const idOf = (key: string) => {
    const s = all.get(key);
    if (!s) throw new CartographError("VALIDATION_FAILED", { message: `Connection points to unknown screen "${key}".` });
    return s.id;
  };
  const wanted = args.connections.map((c) => ({ map_id: mapId, project_id: projectId, source_id: idOf(c.from), target_id: idOf(c.to), label: c.label ?? null, kind: c.kind ?? "navigate" }));
  const currentConns = must(await admin().from("connections").select("id, source_id, target_id, label").eq("map_id", mapId));
  const sig = (c: { source_id: string; target_id: string; label: string | null }) => `${c.source_id}|${c.target_id}|${c.label ?? ""}`;
  const have = new Set(currentConns.map(sig));
  const wantSet = new Set(wanted.map(sig));
  const toInsert = wanted.filter((c, i, arr) => !have.has(sig(c)) && arr.findIndex((x) => sig(x) === sig(c)) === i);
  if (toInsert.length) must(await admin().from("connections").insert(toInsert).select("id"));

  let removedScreens = 0;
  let staleScreens = 0;
  let removedConnections = 0;
  if (args.prune) {
    const syncedIds = new Set(saved.map((s) => s.id));
    const dropConns = currentConns.filter((c) => syncedIds.has(c.source_id) && syncedIds.has(c.target_id) && !wantSet.has(sig(c))).map((c) => c.id);
    if (dropConns.length) must(await admin().from("connections").delete().in("id", dropConns).select("id"));
    removedConnections = dropConns.length;
    const dropScreens = existing.filter((s) => !keys.has(s.key) && s.status !== "manual").map((s) => s.id);
    if (dropScreens.length) must(await admin().from("screens").delete().in("id", dropScreens).select("id"));
    removedScreens = dropScreens.length;
    for (const s of existing) if (dropScreens.includes(s.id)) all.delete(s.key);
  } else if (args.markMissingStale) {
    const stale = existing.filter((s) => !keys.has(s.key) && s.status !== "manual" && s.status !== "stale").map((s) => s.id);
    if (stale.length) must(await admin().from("screens").update({ status: "stale" }).in("id", stale).select("id"));
    staleScreens = stale.length;
  }

  // Place screens that have no position yet (EC5.6).
  const finalConns = must(await admin().from("connections").select("source_id, target_id").eq("map_id", mapId));
  const nodes = [...all.values()].map((s) => ({ id: s.id, x: s.x, y: s.y, aspect: aspectOf(s) }));
  const positions = placeNewNodes(nodes, finalConns.map((c) => ({ source: c.source_id, target: c.target_id })));
  await Promise.all([...positions].map(([id, p]) => admin().from("screens").update({ x: p.x, y: p.y }).eq("id", id)));

  return {
    screensUpserted: saved.length,
    screensCreated: saved.filter((s) => !byKey.has(s.key)).length,
    screensRemoved: removedScreens,
    screensStale: staleScreens,
    connectionsAdded: toInsert.length,
    connectionsRemoved: removedConnections,
  };
}

export const aspectOf = (s: Pick<ScreenRow, "capture">) =>
  s.capture?.width && s.capture?.height ? s.capture.height / s.capture.width : null;

export async function finishSync(args: {
  userId: string;
  projectId: string;
  mapId: string;
  runId: string;
  source: MapSource;
  screens: ScreenInput[];
  connections: ConnectionInput[];
  prune?: boolean;
  errors?: { key?: string; code: string; message: string }[];
}) {
  try {
    const run = maybe(await admin().from("sync_runs").select("id, map_id, status").eq("id", args.runId).maybeSingle());
    if (!run || run.map_id !== args.mapId) throw new CartographError("NOT_FOUND", { message: "Sync run not found for this map." });
    const stats = await applyContent({ ...args, markMissingStale: true });
    const failed = args.screens.filter((s) => s.status === "failed").length;
    const status = failed === 0 && !args.errors?.length ? "succeeded" : failed === args.screens.length ? "failed" : "partial";
    await admin().from("maps").update({ last_synced_at: new Date().toISOString(), source: args.source }).eq("id", args.mapId);
    const version = await createVersion({ mapId: args.mapId, userId: args.userId, label: `Sync from ${args.source}`, source: args.source, auto: true });
    await admin()
      .from("sync_runs")
      .update({ status, stats: { ...stats, failed } as Json, errors: (args.errors ?? []) as Json, finished_at: new Date().toISOString() })
      .eq("id", args.runId);
    return { status, ...stats, failed, versionId: version.id };
  } catch (e) {
    await admin().from("sync_runs").update({ status: "failed", finished_at: new Date().toISOString(), errors: [{ code: (e as CartographError).code ?? "INTERNAL", message: String((e as Error).message) }] as Json }).eq("id", args.runId);
    throw e;
  } finally {
    await releaseLock(args.mapId);
  }
}

export async function buildSnapshot(mapId: string): Promise<MapSnapshot> {
  const { screens, connections } = await getMapContent(mapId);
  const keyOf = new Map(screens.map((s) => [s.id, s.key]));
  return {
    screens: screens.map(({ created_at: _c, updated_at: _u, map_id: _m, project_id: _p, ...rest }) => rest),
    connections: connections.map((c) => ({ source_key: keyOf.get(c.source_id)!, target_key: keyOf.get(c.target_id)!, label: c.label, kind: c.kind })),
  };
}

export async function createVersion(args: { mapId: string; userId: string; label?: string | null; source?: string; auto?: boolean }) {
  const snapshot = await buildSnapshot(args.mapId);
  const row = must(
    await admin()
      .from("map_versions")
      .insert({
        map_id: args.mapId,
        project_id: FILLED_BY_TRIGGER,
        label: args.label ?? null,
        source: args.source ?? "manual",
        auto: args.auto ?? false,
        snapshot: snapshot as unknown as Json,
        screen_count: snapshot.screens.length,
        connection_count: snapshot.connections.length,
        created_by: args.userId,
      })
      .select("id, created_at")
      .single(),
  );
  // EC8.2: prune old automatic versions; named ones stay.
  const autos = must(await admin().from("map_versions").select("id").eq("map_id", args.mapId).eq("auto", true).order("created_at", { ascending: false }));
  const extra = autos.slice(MAX_AUTO_VERSIONS).map((v) => v.id);
  if (extra.length) await admin().from("map_versions").delete().in("id", extra);
  return row;
}

/** Restore = save current state as a version, then replace content with the snapshot (undoable). */
export async function restoreVersion(args: { userId: string; projectId: string; mapId: string; versionId: string }) {
  const v = maybe(await admin().from("map_versions").select("snapshot, map_id, created_at").eq("id", args.versionId).maybeSingle());
  if (!v || v.map_id !== args.mapId) throw new CartographError("NOT_FOUND", { message: "Version not found." });
  await createVersion({ mapId: args.mapId, userId: args.userId, label: "Before restore", source: "restore", auto: true });
  const snap = v.snapshot as unknown as MapSnapshot;
  must(await admin().from("screens").delete().eq("map_id", args.mapId).select("id"));
  if (snap.screens.length) {
    must(
      await admin()
        .from("screens")
        .insert(snap.screens.map((s) => ({ ...s, capture: s.capture as Json, map_id: args.mapId, project_id: args.projectId })))
        .select("id"),
    );
  }
  const screens = must(await admin().from("screens").select("id, key").eq("map_id", args.mapId));
  const idOf = new Map(screens.map((s) => [s.key, s.id]));
  const conns = snap.connections
    .filter((c) => idOf.has(c.source_key) && idOf.has(c.target_key))
    .map((c) => ({ map_id: args.mapId, project_id: args.projectId, source_id: idOf.get(c.source_key)!, target_id: idOf.get(c.target_key)!, label: c.label, kind: c.kind }));
  if (conns.length) must(await admin().from("connections").insert(conns).select("id"));
  return { screens: screens.length, connections: conns.length };
}

/** Signed read URLs for every capture of a map (1 h). */
export async function signCaptures(paths: string[]) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return {} as Record<string, string>;
  const { data, error } = await admin().storage.from("captures").createSignedUrls(unique, 3600);
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
  return out;
}

