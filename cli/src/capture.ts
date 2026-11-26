import { mkdir, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Browser, BrowserContext, Page } from "playwright";
import { CartographError, isCartographError } from "../../shared/errors";
import { expandEnv, type SetupStep, type Spec, type SpecScreen } from "../../shared/spec";
import type { CaptureInfo } from "../../shared/types";
import { runsDir } from "./spec-file";

export type ScreenResult = {
  key: string;
  status: "ok" | "warning" | "failed" | "manual";
  errorCode?: string;
  errorMessage?: string;
  viewportFile?: string;
  fullFile?: string;
  capture?: CaptureInfo;
};
export type RunManifest = { runId: string; createdAt: string; root: string; results: ScreenResult[] };

export async function launchBrowser(): Promise<Browser> {
  let chromium: typeof import("playwright").chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    throw new CartographError("PLAYWRIGHT_MISSING", { message: "Playwright isn't installed.", hint: "Run: npm i -D playwright && npx playwright install chromium" });
  }
  try {
    return await chromium.launch({ headless: true });
  } catch (e) {
    if (/Executable doesn't exist|playwright install/i.test(String((e as Error).message))) throw new CartographError("PLAYWRIGHT_MISSING");
    throw e;
  }
}

/** EC10.7: fail fast with a clear code when the dev server is down. */
export async function checkReachable(baseUrl: string) {
  try {
    const res = await fetch(baseUrl, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(8000) });
    return res.status;
  } catch {
    throw new CartographError("BASE_URL_UNREACHABLE", { message: `Nothing is answering at ${baseUrl}.`, details: { baseUrl } });
  }
}

const isStorageStep = (s: SetupStep) => "localStorage" in s || "sessionStorage" in s || "cookies" in s;

export function screenUrl(spec: Spec, s: SpecScreen) {
  const target = s.url ?? s.route ?? "/";
  return new URL(target, spec.baseUrl.endsWith("/") ? spec.baseUrl : `${spec.baseUrl}/`).toString().replace(/([^:])\/\/+/g, "$1/");
}

async function applyStorage(ctx: BrowserContext, origin: string, steps: SetupStep[], env: NodeJS.ProcessEnv) {
  const cookies = steps.flatMap((s) => ("cookies" in s ? s.cookies : []));
  if (cookies.length) await ctx.addCookies(cookies.map((c) => ({ name: c.name, value: expandEnv(c.value, env), url: origin })));
  const local: Record<string, string> = {};
  const session: Record<string, string> = {};
  for (const s of steps) {
    if ("localStorage" in s) for (const [k, v] of Object.entries(s.localStorage)) local[k] = expandEnv(v, env);
    if ("sessionStorage" in s) for (const [k, v] of Object.entries(s.sessionStorage)) session[k] = expandEnv(v, env);
  }
  if (!Object.keys(local).length && !Object.keys(session).length) return;
  // Seed storage before any app script runs, once per tab: apps that persist their own state on load
  // would otherwise overwrite values written after the page starts.
  await ctx.addInitScript(
    ({ origin: o, l, s }) => {
      if (location.origin !== o || sessionStorage.getItem("__cartograph_seeded")) return;
      localStorage.clear();
      for (const [k, v] of Object.entries(l)) localStorage.setItem(k, v);
      for (const [k, v] of Object.entries(s)) sessionStorage.setItem(k, v);
      sessionStorage.setItem("__cartograph_seeded", "1");
    },
    { origin, l: local, s: session },
  );
}

async function applyActions(page: Page, steps: SetupStep[], timeout: number, env: NodeJS.ProcessEnv, origin: string) {
  for (const [i, s] of steps.entries()) {
    try {
      if ("goto" in s) await page.goto(new URL(s.goto, origin).toString(), { waitUntil: "domcontentloaded", timeout });
      else if ("click" in s) await page.locator(s.click).first().click({ timeout });
      else if ("fill" in s) await page.locator(s.fill).first().fill(expandEnv(s.value, env), { timeout });
      else if ("press" in s) await page.keyboard.press(s.press);
      else if ("waitFor" in s) await page.locator(s.waitFor).first().waitFor({ state: "visible", timeout });
      else if ("waitMs" in s) await page.waitForTimeout(s.waitMs);
      else if ("evaluate" in s) await page.evaluate(s.evaluate);
    } catch (e) {
      if (isCartographError(e)) throw e;
      throw new CartographError("SETUP_STEP_FAILED", { message: `Setup step ${i + 1} failed.`, details: { step: i, definition: s, cause: String((e as Error).message).split("\n")[0] } });
    }
  }
}

const sameRoute = (a: string, b: string) => {
  try {
    const x = new URL(a);
    const y = new URL(b);
    return x.origin === y.origin && x.pathname.replace(/\/$/, "") === y.pathname.replace(/\/$/, "") && x.hash.split("?")[0] === y.hash.split("?")[0];
  } catch {
    return a === b;
  }
};

export const keyHash = (key: string) => createHash("sha1").update(key).digest("hex").slice(0, 16);

/**
 * Capture every screen of a spec (F10 step 4). One fresh context per screen so storage never leaks
 * between states. Failures are per screen (EC10.10); the run only fails when all of them fail.
 */
export async function captureSpec(spec: Spec, root: string, opts: { only?: string[]; env?: NodeJS.ProcessEnv; onProgress?: (done: number, total: number, key: string) => void } = {}): Promise<RunManifest> {
  const env = opts.env ?? process.env;
  await checkReachable(spec.baseUrl);
  const browser = await launchBrowser();
  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 6)}`;
  const dir = join(runsDir(root), runId);
  await mkdir(dir, { recursive: true });
  const origin = new URL(spec.baseUrl).origin;
  const screens = spec.screens.filter((s) => !opts.only?.length || opts.only.includes(s.key));
  if (opts.only?.length && !screens.length) throw new CartographError("SPEC_INVALID", { message: "None of those keys are in the spec.", details: opts.only.map((k) => ({ path: "only", problem: `Unknown key ${k}` })) });
  const results: ScreenResult[] = [];
  const vp = spec.viewport;

  try {
    for (const [i, s] of screens.entries()) {
      opts.onProgress?.(i, screens.length, s.key);
      if (s.skipCapture) {
        results.push({ key: s.key, status: "manual" });
        continue;
      }
      const timeout = s.timeoutMs ?? spec.defaults?.timeoutMs ?? 15000;
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: vp.deviceScaleFactor ?? 1,
        colorScheme: spec.colorScheme ?? "light",
        reducedMotion: "reduce",
        storageState: spec.auth?.storageState ? join(root, spec.auth.storageState) : undefined,
      });
      const page = await ctx.newPage();
      const consoleErrors: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error" && consoleErrors.length < 20) consoleErrors.push(m.text().slice(0, 500));
      });
      page.on("pageerror", (e) => {
        if (consoleErrors.length < 20) consoleErrors.push(String(e.message).slice(0, 500));
      });
      const steps = [...(spec.defaults?.setup ?? []), ...(s.setup ?? [])];
      const url = screenUrl(spec, s);
      try {
        await applyStorage(ctx, origin, steps.filter(isStorageStep), env);
        await page.goto(url, { waitUntil: spec.defaults?.waitFor ?? "networkidle", timeout });
        await applyActions(page, steps.filter((x) => !isStorageStep(x)), timeout, env, origin);
        // Let transitions settle; reducedMotion handles most animation.
        await page.waitForTimeout(250);
        const finalUrl = page.url();
        const redirected = !sameRoute(finalUrl, url) && !steps.some((x) => "goto" in x || "click" in x);
        const base = keyHash(s.key);
        const viewportFile = join(dir, `${base}-viewport.jpg`);
        await page.screenshot({ path: viewportFile, type: "jpeg", quality: 82, timeout });
        let fullFile: string | undefined;
        let fullHeight: number | undefined;
        if (s.fullPage !== false) {
          fullHeight = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0));
          if (fullHeight > vp.height + 4) {
            fullFile = join(dir, `${base}-full.png`);
            await page.screenshot({ path: fullFile, type: "png", fullPage: true, timeout: timeout * 2 });
          } else fullHeight = undefined;
        }
        results.push({
          key: s.key,
          status: redirected ? "warning" : "ok",
          viewportFile,
          fullFile,
          capture: {
            width: vp.width,
            height: vp.height,
            fullHeight,
            deviceScaleFactor: vp.deviceScaleFactor ?? 1,
            colorScheme: spec.colorScheme ?? "light",
            finalUrl,
            redirected: redirected || undefined,
            pageTitle: (await page.title()).slice(0, 300),
            consoleErrors: consoleErrors.length ? consoleErrors : undefined,
            capturedAt: new Date().toISOString(),
          },
        });
      } catch (e) {
        const err = isCartographError(e)
          ? e
          : /Timeout|timed out/i.test(String((e as Error).message))
            ? new CartographError("CAPTURE_TIMEOUT", { details: { url } })
            : new CartographError("CAPTURE_FAILED", { message: String((e as Error).message).split("\n")[0].slice(0, 300) });
        results.push({ key: s.key, status: "failed", errorCode: err.code, errorMessage: `${err.message}${err.details ? ` ${JSON.stringify(err.details).slice(0, 300)}` : ""}` });
      } finally {
        await ctx.close().catch(() => {});
      }
    }
    opts.onProgress?.(screens.length, screens.length, "");
  } finally {
    await browser.close().catch(() => {});
  }

  const manifest: RunManifest = { runId, createdAt: new Date().toISOString(), root, results };
  await writeFile(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  const captured = results.filter((r) => r.status === "ok" || r.status === "warning").length;
  const attempted = results.filter((r) => r.status !== "manual").length;
  if (attempted > 0 && captured === 0) {
    throw new CartographError("CAPTURE_FAILED", { details: { runId, errors: results.slice(0, 10).map((r) => ({ key: r.key, code: r.errorCode, message: r.errorMessage })) } });
  }
  return manifest;
}
