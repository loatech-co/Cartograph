import { access, readdir, readFile, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { CartographError } from "../../shared/errors";

export type RouteCandidate = { route: string; file: string; line?: number; kind: "page" | "layout" | "route-table" | "router" };
export type Inspection = { root: string; framework: string; candidates: RouteCandidate[]; notes: string[]; specExists: boolean };

const IGNORE = new Set(["node_modules", ".git", ".next", "dist", "build", "out", ".turbo", ".vercel", "coverage", ".cartograph"]);

async function exists(p: string) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function walk(dir: string, max = 4000, out: string[] = []): Promise<string[]> {
  if (out.length >= max) return out;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (IGNORE.has(e.name) || e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) await walk(p, max, out);
    else if (/\.(tsx?|jsx?|mjs|vue|svelte)$/.test(e.name)) out.push(p);
    if (out.length >= max) break;
  }
  return out;
}

/** Next.js app/ router: folder segments → route; route groups and private folders dropped. */
function nextAppRoute(file: string, appDir: string) {
  const parts = relative(appDir, file).split(sep).slice(0, -1);
  const segs = parts.filter((p) => !(p.startsWith("(") && p.endsWith(")")) && !p.startsWith("_") && !p.startsWith("@"));
  return "/" + segs.map((s) => s.replace(/^\[\[?\.\.\.(.+?)\]?\]$/, ":$1*").replace(/^\[(.+)\]$/, ":$1")).join("/");
}

function nextPagesRoute(file: string, pagesDir: string) {
  const rel = relative(pagesDir, file).replace(/\.(tsx?|jsx?)$/, "");
  if (/^(_app|_document|_error|api\b)/.test(rel)) return null;
  return "/" + rel.replace(/(^|\/)index$/, "").replace(/\[(.+?)\]/g, ":$1");
}

/**
 * Finds where routes are declared so the agent can read them (F10 step 2). It doesn't guess states;
 * the agent reads guards and data in the files listed here.
 */
export async function inspectRepo(rootArg: string): Promise<Inspection> {
  const root = resolve(rootArg);
  try {
    const s = await stat(root);
    if (!s.isDirectory()) throw new Error("not a directory");
    await access(root, constants.R_OK);
  } catch {
    throw new CartographError("REPO_NOT_ACCESSIBLE", { details: { root } });
  }
  const pkgPath = join(root, "package.json");
  let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> } = {};
  if (await exists(pkgPath)) {
    try {
      pkg = JSON.parse(await readFile(pkgPath, "utf8"));
    } catch {
      /* unreadable package.json: keep going with file scan */
    }
  }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const candidates: RouteCandidate[] = [];
  const notes: string[] = [];
  let framework = "unknown";

  for (const base of [root, join(root, "src")]) {
    const appDir = join(base, "app");
    if (deps.next && (await exists(appDir))) {
      framework = "next-app";
      for (const f of await walk(appDir)) {
        if (/[\\/]page\.(tsx?|jsx?|mdx)$/.test(f)) candidates.push({ route: nextAppRoute(f, appDir), file: relative(root, f), kind: "page" });
        if (/[\\/]layout\.(tsx?|jsx?)$/.test(f)) candidates.push({ route: nextAppRoute(f, appDir), file: relative(root, f), kind: "layout" });
      }
    }
    const pagesDir = join(base, "pages");
    if (deps.next && (await exists(pagesDir))) {
      framework = framework === "next-app" ? "next-app+pages" : "next-pages";
      for (const f of await walk(pagesDir)) {
        const r = nextPagesRoute(f, pagesDir);
        if (r !== null) candidates.push({ route: r, file: relative(root, f), kind: "page" });
      }
    }
    if (deps["expo-router"] && (await exists(appDir))) {
      framework = "expo-router";
      for (const f of await walk(appDir)) {
        if (!/_layout\.|\+/.test(f)) candidates.push({ route: nextAppRoute(f.replace(/\.(tsx?|jsx?)$/, "/x"), appDir), file: relative(root, f), kind: "page" });
      }
    }
  }

  if (!candidates.length) {
    // React Router, hash routers and hand-written ROUTES tables: list declarations with file:line.
    const files = await walk(root);
    const routeLike = /(?:path|pattern)\s*[:=]\s*["'`](\/[^"'`]*)["'`]|<Route[^>]*\bpath=["'](\/?[^"']*)["']|\bhref=["'](\/[^"'#?]*)["']/g;
    for (const f of files) {
      let text: string;
      try {
        text = await readFile(f, "utf8");
      } catch {
        continue;
      }
      if (text.length > 400_000) continue;
      const isTable = /\bROUTES\b|createBrowserRouter|createHashRouter|<Routes\b|useRoutes\(/.test(text);
      if (!isTable && !/router/i.test(f)) continue;
      const lines = text.split("\n");
      lines.forEach((line, i) => {
        for (const m of line.matchAll(routeLike)) {
          const route = m[1] ?? m[2] ?? m[3];
          if (route !== undefined) candidates.push({ route: route.startsWith("/") ? route : `/${route}`, file: relative(root, f), line: i + 1, kind: isTable ? "route-table" : "router" });
        }
      });
    }
    if (candidates.length) {
      framework = deps["react-router"] || deps["react-router-dom"] ? "react-router" : "custom-router";
      if (framework === "custom-router") notes.push("Routes come from a hand-written table. Read the file around each line for guards (signed in, onboarded) and hash vs path URLs.");
    }
  }

  const unique = new Map<string, RouteCandidate>();
  for (const c of candidates) unique.set(`${c.route}|${c.file}|${c.kind}`, c);
  const list = [...unique.values()].sort((a, b) => a.route.localeCompare(b.route));

  if (!list.length) {
    if (!(await exists(pkgPath))) throw new CartographError("ROUTES_NOT_FOUND", { message: "No package.json and no routes in this folder.", details: { root, searched: ["app/", "pages/", "src/app/", "src/pages/", "router files", "ROUTES tables"] } });
    throw new CartographError("FRAMEWORK_UNSUPPORTED", { details: { root, dependencies: Object.keys(deps).slice(0, 40) } });
  }
  if (list.some((c) => /[:[]/.test(c.route))) notes.push("Dynamic routes (:param or [param]) need a sample value in url, for example /car/123.");
  notes.push("Each screen is one route in one state. Read guards and empty states in the files above and add a screen per state that looks different.");

  return { root, framework, candidates: list.slice(0, 500), notes, specExists: await exists(join(root, "cartograph.json")) };
}
