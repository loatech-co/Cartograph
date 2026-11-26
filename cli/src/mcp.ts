import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { CartographError, isCartographError } from "../../shared/errors";
import { specSchema } from "../../shared/spec";
import { api } from "./api";
import { inspectRepo } from "./inspect";
import { readSpec, writeSpec } from "./spec-file";
import { captureSpec } from "./capture";
import { crawlSite } from "./crawl";
import { latestRun, syncRun } from "./sync";

const ok = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
const err = (e: unknown) => {
  const ce = isCartographError(e)
    ? e
    : e instanceof SyntaxError
      ? new CartographError("SPEC_INVALID", { details: [{ path: "(json)", problem: e.message }] })
      : new CartographError("INTERNAL", { message: String((e as Error)?.message ?? e).slice(0, 500) });
  return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({ error: ce.toJSON() }, null, 2) }] };
};
const wrap = <A,>(fn: (a: A) => Promise<unknown>) => async (a: A) => {
  try {
    return ok(await fn(a));
  } catch (e) {
    return err(e);
  }
};

const rootArg = z.string().optional().describe("Repo folder. Defaults to the folder the agent started the server in.");

/** Local stdio MCP (F10). Runs next to the agent, uses its file access, never asks for GitHub. */
export async function startMcp() {
  const server = new McpServer(
    { name: "cartograph-local", version: "0.1.0" },
    {
      instructions: [
        "Cartograph maps an app's screens. Workflow from a repo:",
        "1) inspect_repo to find where routes are declared;",
        "2) read those files yourself (guards, empty states, modals) and write_spec with one screen per route+state, a 'does' sentence for each (what the user does there), setup steps to reach each state, and connections labeled with the user's action;",
        "3) capture (the dev server must be running at baseUrl);",
        "4) sync to upload. Use crawl only when there's no repo.",
        "Every error has code, message and hint: follow the hint.",
      ].join(" "),
    },
  );
  const root = (r?: string) => r ?? process.cwd();

  const whoami = z.object({});
  server.registerTool("whoami", { title: "Who am I", description: "Check the token and list your Cartograph projects.", inputSchema: whoami, annotations: { readOnlyHint: true } }, wrap<z.infer<typeof whoami>>(async () => api.me()));

  const inspect = z.object({ root: rootArg });
  server.registerTool("inspect_repo", { title: "Inspect repo", description: "Detect the framework and list where routes are declared (file:line). Read those files to find states.", inputSchema: inspect, annotations: { readOnlyHint: true } }, wrap<z.infer<typeof inspect>>(async (a) => inspectRepo(root(a.root))));

  const read = z.object({ root: rootArg, file: z.string().optional() });
  server.registerTool("read_spec", { title: "Read spec", description: "Read and validate cartograph.json.", inputSchema: read, annotations: { readOnlyHint: true } }, wrap<z.infer<typeof read>>(async (a) => readSpec(root(a.root), a.file)));

  const write = z.object({ root: rootArg, file: z.string().optional(), spec: z.union([z.string(), z.record(z.string(), z.unknown())]).describe("The full spec as JSON. Schema: version 1, project, map, baseUrl, viewport, colorScheme, defaults, screens[{key,title,route,url,state,section,does,source,setup[]}], connections[{from,to,label,kind}].") });
  server.registerTool("write_spec", { title: "Write spec", description: "Validate and write cartograph.json. Returns SPEC_INVALID with each JSON path to fix.", inputSchema: write }, wrap<z.infer<typeof write>>(async (a) => writeSpec(root(a.root), a.spec, a.file)));

  const capture = z.object({ root: rootArg, file: z.string().optional(), only: z.array(z.string()).optional().describe("Only these screen keys") });
  server.registerTool("capture", { title: "Capture screens", description: "Open each screen with Playwright in its state and save viewport + full-page captures to .cartograph/runs. Needs the app running at baseUrl.", inputSchema: capture }, wrap<z.infer<typeof capture>>(async (a) => {
    const { spec } = await readSpec(root(a.root), a.file);
    const m = await captureSpec(spec, root(a.root), { only: a.only });
    return { runId: m.runId, captured: m.results.filter((r) => r.status === "ok").length, warnings: m.results.filter((r) => r.status === "warning").map((r) => ({ key: r.key, finalUrl: r.capture?.finalUrl, note: "Redirected: check the setup for this state" })), failed: m.results.filter((r) => r.status === "failed").map((r) => ({ key: r.key, code: r.errorCode, message: r.errorMessage })) };
  }));

  const sync = z.object({ root: rootArg, file: z.string().optional(), prune: z.boolean().default(false).describe("Delete screens that are no longer in the spec"), recapture: z.boolean().default(false), project: z.string().optional(), map: z.string().optional() });
  server.registerTool("sync", { title: "Sync to Cartograph", description: "Upload the latest capture run and update the map (creates the project/map if missing). Set recapture to capture first.", inputSchema: sync }, wrap<z.infer<typeof sync>>(async (a) => {
    const r = root(a.root);
    const { spec } = await readSpec(r, a.file);
    const manifest = a.recapture ? await captureSpec(spec, r) : await latestRun(r);
    const result = await syncRun(spec, manifest, { prune: a.prune, projectRef: a.project, mapName: a.map });
    return { ...result, note: manifest ? undefined : "No capture run found: screens were synced without images. Run capture first." };
  }));

  const crawl = z.object({ root: rootArg, startUrl: z.string(), project: z.string(), map: z.string().optional(), maxDepth: z.number().int().min(0).max(10).optional(), maxPages: z.number().int().min(1).max(1000).optional(), keepQuery: z.boolean().optional(), ignoreRobots: z.boolean().optional().describe("Only for sites you own"), viewport: specSchema.shape.viewport.optional(), colorScheme: z.enum(["light", "dark"]).optional(), sync: z.boolean().default(true) });
  server.registerTool("crawl", { title: "Crawl a site", description: "Fallback when there's no repo: follow same-origin links from startUrl, capture each page and (by default) sync it as a map.", inputSchema: crawl }, wrap<z.infer<typeof crawl>>(async (a) => {
    const r = root(a.root);
    const { spec, manifest, warnings } = await crawlSite(r, { ...a, viewport: a.viewport });
    const result = a.sync ? await syncRun(spec, manifest, { source: "crawl" }) : { pages: spec.screens.length, runId: manifest.runId };
    return { ...result, warnings };
  }));

  const getMap = z.object({ mapId: z.string() });
  server.registerTool("get_map", { title: "Get map", description: "Read a map's screens and arrows from Cartograph.", inputSchema: getMap, annotations: { readOnlyHint: true } }, wrap<z.infer<typeof getMap>>(async (a) => api.getMap(a.mapId)));

  await server.connect(new StdioServerTransport());
  console.error("[cartograph] local MCP ready");
}
