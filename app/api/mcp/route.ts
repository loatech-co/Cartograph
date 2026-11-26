import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { z } from "zod";
import { CartographError } from "@/shared/errors";
import { connectionInputSchema, screenInputSchema, type ScreenRow } from "@/shared/types";
import { fail, toCartographError } from "@/lib/api/respond";
import { rateLimit } from "@/lib/api/rate-limit";
import { userFromToken, randomShareToken } from "@/lib/domain/tokens";
import { requireMapRole, requireProjectRole } from "@/lib/domain/authorize";
import { createMapIn, createProjectFor, listProjectsFor, resolveProject } from "@/lib/domain/projects";
import { applyContent, createVersion, getMapContent, requestUploads } from "@/lib/domain/maps";
import { getAdminClient } from "@/lib/supabase/admin";
import { autoLayout } from "@/lib/layout";
import { env } from "@/lib/env";

/**
 * Remote MCP (F12). Reads and edits maps from anywhere with an API token. It can't capture
 * screenshots (no browser on the server): the local `cartograph mcp` does that.
 */

type Ctx = { http?: { authInfo?: { extra?: Record<string, unknown> } } };

const userOf = (ctx: unknown) => {
  const id = (ctx as Ctx).http?.authInfo?.extra?.userId;
  if (typeof id !== "string") throw new CartographError("AUTH_REQUIRED");
  return id;
};

const result = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
const failure = (e: unknown) => ({ isError: true, content: [{ type: "text" as const, text: JSON.stringify({ error: toCartographError(e).toJSON() }, null, 2) }] });

function tool<S extends z.ZodType>(fn: (args: z.infer<S>, userId: string) => Promise<unknown>) {
  return async (args: z.infer<S>, ctx: unknown) => {
    try {
      return result(await fn(args, userOf(ctx)));
    } catch (e) {
      return failure(e);
    }
  };
}

const uuid = z.string().uuid();

const handler = createMcpHandler(
  (server) => {
    const listProjects = z.object({});
    server.registerTool("list_projects", { title: "List projects", description: "Projects you belong to, with your role.", inputSchema: listProjects, annotations: { readOnlyHint: true } }, tool<typeof listProjects>(async (_, u) => ({ projects: await listProjectsFor(u) })));

    const createProject = z.object({ name: z.string().min(1).max(80), baseUrl: z.string().max(500).optional(), description: z.string().max(500).optional() });
    server.registerTool("create_project", { title: "Create project", description: "Create a project (one per product). You become its owner. A first map named Sitemap is created.", inputSchema: createProject }, tool<typeof createProject>(async (a, u) => {
      const project = await createProjectFor(u, a);
      const map = await createMapIn(u, project.id, { name: "Sitemap" });
      return { project, map };
    }));

    const listMaps = z.object({ project: z.string().describe("Project id or exact name") });
    server.registerTool("list_maps", { title: "List maps", description: "Maps in a project.", inputSchema: listMaps, annotations: { readOnlyHint: true } }, tool<typeof listMaps>(async (a, u) => {
      const p = await resolveProject(u, a.project);
      const { data, error } = await getAdminClient().from("maps").select("id, name, source, last_synced_at, updated_at").eq("project_id", p.id).order("updated_at", { ascending: false });
      if (error) throw error;
      return { project: { id: p.id, name: p.name }, maps: data };
    }));

    const createMap = z.object({ project: z.string(), name: z.string().max(80).optional() });
    server.registerTool("create_map", { title: "Create map", description: "Add a blank map to a project.", inputSchema: createMap }, tool<typeof createMap>(async (a, u) => {
      const p = await resolveProject(u, a.project);
      await requireProjectRole(u, p.id, "editor", { write: true });
      return { map: await createMapIn(u, p.id, { name: a.name }) };
    }));

    const getMap = z.object({ mapId: uuid });
    server.registerTool("get_map", { title: "Get map", description: "Screens (with what the user does) and arrows of a map. Capture paths are storage paths, not URLs.", inputSchema: getMap, annotations: { readOnlyHint: true } }, tool<typeof getMap>(async (a, u) => {
      const { map, role } = await requireMapRole(u, a.mapId, "viewer");
      const { screens, connections } = await getMapContent(map.id);
      const keyOf = new Map(screens.map((s) => [s.id, s.key]));
      return {
        map: { id: map.id, name: map.name, source: map.source, last_synced_at: map.last_synced_at },
        role,
        screens: screens.map((s) => ({ key: s.key, title: s.title, route: s.route, url: s.url, state: s.state, section: s.section, does: s.does, status: s.status, error_code: s.error_code })),
        connections: connections.map((c) => ({ from: keyOf.get(c.source_id), to: keyOf.get(c.target_id), label: c.label, kind: c.kind })),
      };
    }));

    const upsertScreens = z.object({ mapId: uuid, screens: z.array(screenInputSchema).min(1).max(500) });
    server.registerTool("upsert_screens", { title: "Add or update screens", description: "Create or update screens by key. Existing positions, notes and descriptions are kept when you leave them out. New screens are placed beside the drawing.", inputSchema: upsertScreens }, tool<typeof upsertScreens>(async (a, u) => {
      const { map } = await requireMapRole(u, a.mapId, "editor", { write: true });
      return applyContent({ userId: u, projectId: map.project_id, mapId: map.id, screens: a.screens, connections: [] });
    }));

    const upsertConnections = z.object({ mapId: uuid, connections: z.array(connectionInputSchema).min(1).max(2000) });
    server.registerTool("upsert_connections", { title: "Add arrows", description: "Add arrows between screens by key. label is what the user does (\"Tap Save\"). Duplicates are ignored.", inputSchema: upsertConnections }, tool<typeof upsertConnections>(async (a, u) => {
      const { map } = await requireMapRole(u, a.mapId, "editor", { write: true });
      return applyContent({ userId: u, projectId: map.project_id, mapId: map.id, screens: [], connections: a.connections });
    }));

    const deleteScreens = z.object({ mapId: uuid, keys: z.array(z.string()).min(1).max(500) });
    server.registerTool("delete_screens", { title: "Delete screens", description: "Delete screens by key, with their arrows and comments.", inputSchema: deleteScreens, annotations: { destructiveHint: true } }, tool<typeof deleteScreens>(async (a, u) => {
      const { map } = await requireMapRole(u, a.mapId, "editor", { write: true });
      const { data, error } = await getAdminClient().from("screens").delete().eq("map_id", map.id).in("key", a.keys).select("key");
      if (error) throw error;
      const deleted = (data ?? []).map((d) => d.key);
      return { deleted, notFound: a.keys.filter((k) => !deleted.includes(k)) };
    }));

    const layout = z.object({ mapId: uuid, direction: z.enum(["TB", "LR"]).default("TB") });
    server.registerTool("auto_layout", { title: "Auto layout", description: "Re-arrange every screen as a tree (TB) or a flow (LR). Overwrites manual positions; a version is saved first.", inputSchema: layout }, tool<typeof layout>(async (a, u) => {
      const { map } = await requireMapRole(u, a.mapId, "editor", { write: true });
      await createVersion({ mapId: map.id, userId: u, label: "Before auto layout", source: "mcp", auto: true });
      const { screens, connections } = await getMapContent(map.id);
      const pos = autoLayout(
        screens.map((s: ScreenRow) => ({ id: s.id, aspect: s.capture?.width && s.capture?.height ? s.capture.height / s.capture.width : null })),
        connections.filter((c) => c.kind !== "back").map((c) => ({ source: c.source_id, target: c.target_id })),
        a.direction,
      );
      await Promise.all([...pos].map(([id, p]) => getAdminClient().from("screens").update({ x: p.x, y: p.y }).eq("id", id)));
      return { moved: pos.size };
    }));

    const upload = z.object({ mapId: uuid, files: z.array(z.object({ key: z.string(), kind: z.enum(["viewport", "full"]), contentType: z.enum(["image/png", "image/jpeg", "image/webp"]) })).min(1).max(100) });
    server.registerTool("request_capture_upload", { title: "Get upload URLs", description: "Signed URLs to PUT capture images to. Then call upsert_screens with capture.viewport / capture.full set to the returned paths.", inputSchema: upload }, tool<typeof upload>(async (a, u) => {
      const { map } = await requireMapRole(u, a.mapId, "editor", { write: true });
      return { uploads: await requestUploads(map.project_id, map.id, a.files) };
    }));

    const comment = z.object({ mapId: uuid, key: z.string(), body: z.string().min(1).max(4000) });
    server.registerTool("add_comment", { title: "Comment on a screen", description: "Leave a comment on a screen, as you.", inputSchema: comment }, tool<typeof comment>(async (a, u) => {
      const { map } = await requireMapRole(u, a.mapId, "viewer");
      const { data: s } = await getAdminClient().from("screens").select("id").eq("map_id", map.id).eq("key", a.key).maybeSingle();
      if (!s) throw new CartographError("SCREEN_NOT_FOUND");
      const { data, error } = await getAdminClient().from("comments").insert({ screen_id: s.id, map_id: map.id, project_id: map.project_id, author_id: u, body: a.body.trim() }).select("id").single();
      if (error) throw error;
      return { commentId: data.id };
    }));

    const version = z.object({ mapId: uuid, label: z.string().max(120).optional() });
    server.registerTool("create_version", { title: "Save a version", description: "Save a named snapshot of the map.", inputSchema: version }, tool<typeof version>(async (a, u) => {
      await requireMapRole(u, a.mapId, "editor", { write: true });
      return { version: await createVersion({ mapId: a.mapId, userId: u, label: a.label ?? "Saved by agent", source: "mcp", auto: false }) };
    }));

    const share = z.object({ mapId: uuid, expiresInDays: z.number().int().min(1).max(365).optional() });
    server.registerTool("get_share_link", { title: "Create a share link", description: "A view-only public link to the map (no comments or notes).", inputSchema: share }, tool<typeof share>(async (a, u) => {
      const { map } = await requireMapRole(u, a.mapId, "editor", { write: true });
      const token = randomShareToken();
      const expires = a.expiresInDays ? new Date(Date.now() + a.expiresInDays * 86400000).toISOString() : null;
      const { error } = await getAdminClient().from("share_links").insert({ map_id: map.id, project_id: map.project_id, token, created_by: u, expires_at: expires });
      if (error) throw error;
      return { url: `${env.siteUrl}/share/${token}`, expiresAt: expires };
    }));
  },
  { serverInfo: { name: "cartograph", version: "0.1.0" } },
);

const authed = withMcpAuth(
  handler,
  async (_req, bearer) => {
    if (!bearer) return undefined;
    try {
      const { userId, tokenId } = await userFromToken(bearer);
      return { token: bearer, clientId: tokenId, scopes: ["maps"], extra: { userId } };
    } catch {
      return undefined;
    }
  },
  { required: true },
);

/** EC12.1: a bad or missing token gets a typed error body (code + hint), not just a bare 401. */
async function route(req: Request) {
  try {
    const { tokenId } = await userFromToken(req.headers.get("authorization"));
    rateLimit(tokenId);
  } catch (e) {
    const res = fail(e);
    if (res.status === 401) res.headers.set("WWW-Authenticate", 'Bearer realm="cartograph", error="invalid_token"');
    return res;
  }
  return authed(req);
}

export { route as GET, route as POST, route as DELETE };
