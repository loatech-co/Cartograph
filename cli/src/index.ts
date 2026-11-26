import { parseArgs } from "node:util";
import { isCartographError, CartographError } from "../../shared/errors";
import { saveConfig, getConfig } from "./config";
import { api } from "./api";
import { inspectRepo } from "./inspect";
import { readSpec } from "./spec-file";
import { captureSpec } from "./capture";
import { crawlSite } from "./crawl";
import { latestRun, syncRun } from "./sync";
import { startMcp } from "./mcp";

const HELP = `cartograph — map your app's screens

Usage
  cartograph login --token cgt_… [--url https://…]   Save credentials to ~/.cartograph/config.json
  cartograph whoami                                  Check the token
  cartograph inspect [--root .]                      Where routes are declared
  cartograph validate [--root .] [--file cartograph.json]
  cartograph capture [--root .] [--only key1,key2]   Capture screens to .cartograph/runs
  cartograph sync [--root .] [--recapture] [--prune] Upload the latest run and update the map
  cartograph crawl <url> --project NAME [--map NAME] [--max-pages 100] [--max-depth 3]
  cartograph mcp                                     Start the local MCP server (stdio)

Env: CARTOGRAPH_URL, CARTOGRAPH_TOKEN`;

const print = (data: unknown) => process.stdout.write(JSON.stringify(data, null, 2) + "\n");

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      root: { type: "string", default: process.cwd() },
      file: { type: "string" },
      only: { type: "string" },
      token: { type: "string" },
      url: { type: "string" },
      project: { type: "string" },
      map: { type: "string" },
      prune: { type: "boolean", default: false },
      recapture: { type: "boolean", default: false },
      "max-pages": { type: "string" },
      "max-depth": { type: "string" },
      "ignore-robots": { type: "boolean", default: false },
    },
  });
  const progress = (done: number, total: number, key: string) => process.stderr.write(`\r[cartograph] ${done}/${total} ${key.padEnd(40).slice(0, 40)}`);

  switch (cmd) {
    case "login": {
      if (!values.token?.startsWith("cgt_")) throw new CartographError("TOKEN_INVALID", { hint: "Pass --token cgt_… from Settings → API tokens." });
      const file = await saveConfig({ token: values.token, ...(values.url ? { url: values.url } : {}) });
      const me = await api.me();
      return print({ saved: file, user: me.user.email, projects: me.projects.length });
    }
    case "whoami":
      return print({ url: (await getConfig()).url, ...(await api.me()) });
    case "inspect":
      return print(await inspectRepo(values.root));
    case "validate": {
      const { path, spec } = await readSpec(values.root, values.file);
      return print({ ok: true, path, screens: spec.screens.length, connections: spec.connections.length });
    }
    case "capture": {
      const { spec } = await readSpec(values.root, values.file);
      const m = await captureSpec(spec, values.root, { only: values.only?.split(",").map((s) => s.trim()).filter(Boolean), onProgress: progress });
      process.stderr.write("\n");
      return print({ runId: m.runId, results: m.results.map((r) => ({ key: r.key, status: r.status, error: r.errorCode })) });
    }
    case "sync": {
      const { spec } = await readSpec(values.root, values.file);
      const manifest = values.recapture ? await captureSpec(spec, values.root, { onProgress: progress }) : await latestRun(values.root);
      if (values.recapture) process.stderr.write("\n");
      return print(await syncRun(spec, manifest, { prune: values.prune, projectRef: values.project, mapName: values.map, onProgress: (m) => process.stderr.write(`[cartograph] ${m}\n`) }));
    }
    case "crawl": {
      const startUrl = positionals[0];
      if (!startUrl || !values.project) throw new CartographError("VALIDATION_FAILED", { message: "Usage: cartograph crawl <url> --project NAME" });
      const { spec, manifest, warnings } = await crawlSite(values.root, {
        startUrl,
        project: values.project,
        map: values.map,
        maxPages: values["max-pages"] ? Number(values["max-pages"]) : undefined,
        maxDepth: values["max-depth"] ? Number(values["max-depth"]) : undefined,
        ignoreRobots: values["ignore-robots"],
        onProgress: (m) => process.stderr.write(`[cartograph] ${m}\n`),
      });
      return print({ ...(await syncRun(spec, manifest, { source: "crawl" })), warnings });
    }
    case "mcp":
      return startMcp();
    case undefined:
    case "help":
    case "--help":
    case "-h":
      return void process.stdout.write(HELP + "\n");
    default:
      process.stderr.write(`Unknown command "${cmd}".\n\n${HELP}\n`);
      process.exitCode = 2;
  }
}

main().catch((e) => {
  const err = isCartographError(e) ? e : new CartographError("INTERNAL", { message: String((e as Error)?.message ?? e) });
  process.stderr.write(`\n[cartograph] ${err.code}: ${err.message}\n  → ${err.hint}\n`);
  if (err.details) process.stderr.write(`  details: ${JSON.stringify(err.details, null, 2).slice(0, 2000)}\n`);
  process.exitCode = 1;
});
