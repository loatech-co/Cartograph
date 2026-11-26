import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { CartographError } from "../../shared/errors";
import type { Spec } from "../../shared/spec";
import { checkReachable, keyHash, launchBrowser, type RunManifest, type ScreenResult } from "./capture";
import { runsDir } from "./spec-file";

export type CrawlOptions = {
  startUrl: string;
  project: string;
  map?: string;
  maxDepth?: number;
  maxPages?: number;
  keepQuery?: boolean;
  ignoreRobots?: boolean;
  viewport?: { width: number; height: number; deviceScaleFactor?: number };
  colorScheme?: "light" | "dark";
  storageState?: string;
  onProgress?: (msg: string) => void;
};

const SKIP_EXT = /\.(pdf|zip|png|jpe?g|gif|svg|webp|mp4|mp3|dmg|exe|csv|xlsx?|docx?)$/i;

/** EC11.2 / EC11.3: hash routes are pages; query strings dropped unless keepQuery. */
function normalize(raw: string, keepQuery: boolean): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!keepQuery) u.search = "";
    if (!u.hash.startsWith("#/")) u.hash = "";
    u.pathname = u.pathname.replace(/\/+$/, "") || "/";
    return u.toString();
  } catch {
    return null;
  }
}

async function robotsDisallows(origin: string): Promise<string[]> {
  try {
    const res = await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return [];
    const text = await res.text();
    const out: string[] = [];
    let applies = false;
    for (const line of text.split("\n")) {
      const [k, ...rest] = line.split(":");
      const v = rest.join(":").trim();
      if (/^user-agent$/i.test(k.trim())) applies = v === "*";
      else if (applies && /^disallow$/i.test(k.trim()) && v) out.push(v);
    }
    return out;
  } catch {
    return [];
  }
}

const label = (path: string) => {
  const last = path.split("/").filter(Boolean).pop();
  return last ? decodeURIComponent(last).replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "Home";
};

/** F11: breadth-first crawl of one origin, capturing as it goes. Returns a spec + run for syncRun. */
export async function crawlSite(root: string, o: CrawlOptions): Promise<{ spec: Spec; manifest: RunManifest; warnings: { code: string; message: string }[] }> {
  const start = normalize(o.startUrl, !!o.keepQuery);
  if (!start) throw new CartographError("VALIDATION_FAILED", { message: "startUrl must be an http(s) URL." });
  await checkReachable(start);
  const origin = new URL(start).origin;
  const maxDepth = o.maxDepth ?? 3;
  const maxPages = Math.min(o.maxPages ?? 100, 1000);
  const disallow = o.ignoreRobots ? [] : await robotsDisallows(origin);
  const vp = o.viewport ?? { width: 1440, height: 900, deviceScaleFactor: 1 };

  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-crawl-${randomUUID().slice(0, 6)}`;
  const dir = join(runsDir(root), runId);
  await mkdir(dir, { recursive: true });

  const browser = await launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor ?? 1, colorScheme: o.colorScheme ?? "light", reducedMotion: "reduce", storageState: o.storageState });
  const queue: { url: string; depth: number; from?: string }[] = [{ url: start, depth: 0 }];
  const seen = new Set([start]);
  const results: ScreenResult[] = [];
  const screens: Spec["screens"] = [];
  const edges = new Map<string, { from: string; to: string }>();
  const external = new Set<string>();
  const finals: string[] = [];
  const keyOf = (url: string) => {
    const u = new URL(url);
    return `page:${u.pathname}${u.hash}${u.search}`.slice(0, 200);
  };

  try {
    while (queue.length && screens.length < maxPages) {
      const { url, depth, from } = queue.shift()!;
      const key = keyOf(url);
      if (from) edges.set(`${from}>${key}`, { from, to: key });
      if (screens.some((s) => s.key === key)) continue;
      o.onProgress?.(`Crawling ${screens.length + 1}/${maxPages}: ${url}`);
      const page = await ctx.newPage();
      try {
        await page.goto(url, { waitUntil: "networkidle", timeout: 20000 });
        await page.waitForTimeout(200);
        const finalUrl = page.url();
        finals.push(normalize(finalUrl, !!o.keepQuery) ?? finalUrl);
        const title = (await page.title()).trim();
        const base = keyHash(key);
        const viewportFile = join(dir, `${base}-viewport.jpg`);
        await page.screenshot({ path: viewportFile, type: "jpeg", quality: 82 });
        const fullHeight = await page.evaluate(() => document.documentElement.scrollHeight);
        let fullFile: string | undefined;
        if (fullHeight > vp.height + 4) {
          fullFile = join(dir, `${base}-full.png`);
          await page.screenshot({ path: fullFile, type: "png", fullPage: true });
        }
        const path = new URL(url).pathname + new URL(url).hash;
        screens.push({ key, title: (title || label(path)).slice(0, 160), route: path, url: path, section: path.split("/").filter(Boolean)[0] ?? (path.startsWith("/#/") ? path.split("/")[2] : undefined) ?? "Home" });
        results.push({ key, status: normalize(finalUrl, !!o.keepQuery) === url ? "ok" : "warning", viewportFile, fullFile, capture: { width: vp.width, height: vp.height, fullHeight: fullFile ? fullHeight : undefined, deviceScaleFactor: vp.deviceScaleFactor ?? 1, finalUrl, redirected: normalize(finalUrl, !!o.keepQuery) !== url || undefined, pageTitle: title.slice(0, 300), capturedAt: new Date().toISOString() } });

        if (depth < maxDepth) {
          const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => (a as HTMLAnchorElement).href));
          for (const h of hrefs) {
            if (/^(mailto|tel|javascript):/i.test(h) || SKIP_EXT.test(h.split("?")[0])) continue;
            const n = normalize(h, !!o.keepQuery);
            if (!n) continue;
            if (new URL(n).origin !== origin) {
              external.add(new URL(n).origin);
              continue;
            }
            if (disallow.some((d) => new URL(n).pathname.startsWith(d))) continue;
            if (seen.has(n)) {
              edges.set(`${key}>${keyOf(n)}`, { from: key, to: keyOf(n) });
              continue;
            }
            seen.add(n);
            queue.push({ url: n, depth: depth + 1, from: key });
          }
        }
      } catch (e) {
        const path = new URL(url).pathname + new URL(url).hash;
        screens.push({ key, title: label(path), route: path, url: path });
        results.push({ key, status: "failed", errorCode: /Timeout/i.test(String(e)) ? "CAPTURE_TIMEOUT" : "CAPTURE_FAILED", errorMessage: String((e as Error).message).split("\n")[0].slice(0, 300) });
      } finally {
        await page.close().catch(() => {});
      }
    }
  } finally {
    await browser.close().catch(() => {});
  }

  const warnings: { code: string; message: string }[] = [];
  // EC11.6: every page landed on the same URL that isn't where we asked to go.
  if (finals.length >= 2 && new Set(finals).size === 1 && finals[0] !== start) {
    throw new CartographError("AUTH_REQUIRED_SITE", { details: { loginUrl: finals[0] } });
  }
  if (screens.length < 3) warnings.push({ code: "LOW_COVERAGE", message: `Only ${screens.length} pages found. Apps that navigate with click handlers hide links; map it from the repo instead.` });
  if (queue.length) warnings.push({ code: "LIMIT_REACHED", message: `Stopped at ${maxPages} pages; ${queue.length} more were queued. Raise maxPages to go further.` });

  const keys = new Set(screens.map((s) => s.key));
  const spec: Spec = {
    version: 1,
    project: o.project,
    map: o.map ?? `Crawl of ${new URL(start).host}`,
    baseUrl: origin,
    viewport: { width: vp.width, height: vp.height, deviceScaleFactor: vp.deviceScaleFactor },
    colorScheme: o.colorScheme,
    screens,
    connections: [...edges.values()].filter((e) => keys.has(e.from) && keys.has(e.to) && e.from !== e.to).map((e) => ({ from: e.from, to: e.to, kind: "navigate" as const })),
  };
  const manifest: RunManifest = { runId, createdAt: new Date().toISOString(), root, results };
  await writeFile(join(dir, "manifest.json"), JSON.stringify({ ...manifest, spec, external: [...external] }, null, 2));
  return { spec, manifest, warnings };
}
