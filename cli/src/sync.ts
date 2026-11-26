import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { CartographError } from "../../shared/errors";
import type { Spec } from "../../shared/spec";
import type { ConnectionInput, ScreenInput } from "../../shared/types";
import { api, ensureMap, ensureProject, putSigned } from "./api";
import type { RunManifest } from "./capture";
import { runsDir } from "./spec-file";

export async function latestRun(root: string): Promise<RunManifest | null> {
  try {
    const runs = (await readdir(runsDir(root))).sort().reverse();
    for (const r of runs) {
      try {
        return JSON.parse(await readFile(join(runsDir(root), r, "manifest.json"), "utf8")) as RunManifest;
      } catch {
        /* incomplete run */
      }
    }
  } catch {
    /* no runs yet */
  }
  return null;
}

/**
 * Upload a run's captures and upsert the map (F10 step 5). Captures stay in .cartograph/runs, so a
 * failed sync can be retried without capturing again (EC10.12).
 */
export async function syncRun(spec: Spec, manifest: RunManifest | null, opts: { prune?: boolean; source?: "repo" | "crawl" | "file"; projectRef?: string; mapName?: string; onProgress?: (msg: string) => void } = {}) {
  const source = opts.source ?? "repo";
  const { project, created: projectCreated } = await ensureProject(opts.projectRef ?? spec.project, { create: true, baseUrl: spec.baseUrl.startsWith("http") ? spec.baseUrl : undefined });
  if (project.archived_at) throw new CartographError("PROJECT_ARCHIVED");
  const { map, created: mapCreated } = await ensureMap(project.id, opts.mapName ?? spec.map, source);
  const { runId } = await api.beginSync(map.id, source);
  const results = new Map((manifest?.results ?? []).map((r) => [r.key, r]));

  // 1. Upload images.
  const files = [...results.values()].flatMap((r) => [
    ...(r.viewportFile ? [{ key: r.key, kind: "viewport" as const, contentType: "image/jpeg" as const, file: r.viewportFile }] : []),
    ...(r.fullFile ? [{ key: r.key, kind: "full" as const, contentType: "image/png" as const, file: r.fullFile }] : []),
  ]);
  const paths = new Map<string, { viewport?: string; full?: string }>();
  const uploadErrors: { key: string; code: string; message: string }[] = [];
  for (let i = 0; i < files.length; i += 50) {
    const batch = files.slice(i, i + 50);
    const { uploads } = await api.uploads(map.id, batch.map(({ key, kind, contentType }) => ({ key, kind, contentType })));
    await Promise.all(
      uploads.map(async (u, j) => {
        const f = batch[j];
        try {
          await putSigned(u.signedUrl, await readFile(f.file), f.contentType);
          paths.set(u.key, { ...paths.get(u.key), [u.kind]: u.path });
        } catch (e) {
          uploadErrors.push({ key: u.key, code: (e as CartographError).code ?? "UPLOAD_FAILED", message: String((e as Error).message) });
        }
      }),
    );
    opts.onProgress?.(`Uploaded ${Math.min(i + 50, files.length)} of ${files.length} images`);
  }

  // 2. Screens and arrows.
  const screens: ScreenInput[] = spec.screens.map((s) => {
    const r = results.get(s.key);
    const p = paths.get(s.key);
    const failedUpload = uploadErrors.find((e) => e.key === s.key);
    const status = s.skipCapture ? "manual" : !r ? undefined : failedUpload ? "failed" : r.status === "manual" ? "manual" : r.status;
    return {
      key: s.key,
      title: s.title,
      route: s.route ?? null,
      url: s.url ?? s.route ?? null,
      state: s.state ?? null,
      section: s.section ?? null,
      does: s.does ?? null,
      notes: s.notes ?? null,
      source_ref: s.source ?? null,
      status,
      error_code: failedUpload?.code ?? r?.errorCode ?? null,
      error_message: failedUpload?.message ?? r?.errorMessage ?? null,
      capture: p?.viewport && r?.capture ? { ...r.capture, viewport: p.viewport, full: p.full } : undefined,
    };
  });
  const connections: ConnectionInput[] = spec.connections.map((c) => ({ from: c.from, to: c.to, label: c.label ?? null, kind: c.kind ?? "navigate" }));
  const captureErrors = [...results.values()].filter((r) => r.status === "failed").map((r) => ({ key: r.key, code: r.errorCode ?? "CAPTURE_FAILED", message: r.errorMessage ?? "" }));
  const summary = await api.finishSync(map.id, runId, { source, screens, connections, prune: !!opts.prune, errors: [...captureErrors, ...uploadErrors] });

  return {
    project: { id: project.id, name: project.name, created: projectCreated },
    map: { id: map.id, name: map.name, created: mapCreated },
    ...summary,
    failures: [...captureErrors, ...uploadErrors],
  };
}
