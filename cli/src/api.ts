import { CartographError, fromBody } from "../../shared/errors";
import type { ConnectionInput, ScreenInput } from "../../shared/types";
import { getConfig } from "./config";

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { url, token } = await getConfig();
  let res: Response;
  try {
    res = await fetch(`${url}/api/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    throw new CartographError("NETWORK_ERROR", { details: { url, cause: String((e as Error).message) } });
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new CartographError(res.status >= 500 ? "INTERNAL" : "NETWORK_ERROR", { message: `Unexpected response from ${url} (${res.status}).`, hint: "Check CARTOGRAPH_URL points at a Cartograph app." });
  }
  if (!res.ok) throw fromBody((json as { error?: unknown })?.error, res.status);
  return json as T;
}

export type Project = { id: string; name: string; slug: string; base_url: string | null; role: string; archived_at: string | null };
export type MapInfo = { id: string; name: string; source: string; last_synced_at: string | null };

export const api = {
  me: () => call<{ user: { email: string; display_name: string | null }; projects: Project[] }>("GET", "/me"),
  projects: () => call<{ projects: Project[] }>("GET", "/projects"),
  createProject: (name: string, baseUrl?: string) => call<{ project: Project }>("POST", "/projects", { name, baseUrl }),
  maps: (projectId: string) => call<{ maps: MapInfo[] }>("GET", `/projects/${projectId}/maps`),
  createMap: (projectId: string, name: string, source: string) => call<{ map: MapInfo }>("POST", `/projects/${projectId}/maps`, { name, source }),
  getMap: (mapId: string) => call<{ map: MapInfo; screens: unknown[]; connections: unknown[] }>("GET", `/maps/${mapId}`),
  beginSync: (mapId: string, source: string) => call<{ runId: string }>("POST", `/maps/${mapId}/sync`, { source }),
  uploads: (mapId: string, files: { key: string; kind: "viewport" | "full"; contentType: "image/png" | "image/jpeg" }[]) =>
    call<{ uploads: { key: string; kind: "viewport" | "full"; path: string; signedUrl: string }[] }>("POST", `/maps/${mapId}/uploads`, { files }),
  finishSync: (mapId: string, runId: string, body: { source: string; screens: ScreenInput[]; connections: ConnectionInput[]; prune: boolean; errors?: { key?: string; code: string; message: string }[] }) =>
    call<Record<string, unknown>>("POST", `/maps/${mapId}/sync/${runId}`, body),
};

/** Find a project by name (or id); create it when it doesn't exist and `create` is set. */
export async function ensureProject(ref: string, opts: { create: boolean; baseUrl?: string }) {
  const { projects } = await api.projects();
  const hit = projects.filter((p) => p.id === ref || p.name.toLowerCase() === ref.toLowerCase() || p.slug === ref.toLowerCase());
  if (hit.length > 1) throw new CartographError("CONFLICT", { message: `More than one project is called "${ref}".`, hint: "Use the project id." });
  if (hit[0]) return { project: hit[0], created: false };
  if (!opts.create) throw new CartographError("PROJECT_NOT_FOUND", { details: { available: projects.map((p) => p.name) } });
  return { project: (await api.createProject(ref, opts.baseUrl)).project, created: true };
}

export async function ensureMap(projectId: string, name: string, source: string) {
  const { maps } = await api.maps(projectId);
  const hit = maps.find((m) => m.id === name || m.name.toLowerCase() === name.toLowerCase());
  if (hit) return { map: hit, created: false };
  return { map: (await api.createMap(projectId, name, source)).map, created: true };
}

/** PUT a file to a Supabase signed upload URL, with retries (EC10.16). */
export async function putSigned(url: string, body: Buffer, contentType: string) {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { method: "PUT", headers: { "content-type": contentType, "x-upsert": "false" }, body: new Uint8Array(body), signal: AbortSignal.timeout(120_000) });
      if (res.ok) return;
      last = `${res.status} ${await res.text().catch(() => "")}`;
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 500 * 2 ** i));
  }
  throw new CartographError("UPLOAD_FAILED", { details: String(last) });
}
