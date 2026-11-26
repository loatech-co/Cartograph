import { z } from "zod";
import { CartographError } from "./errors";

/** cartograph.json — written by the agent from the repo (docs/REQUIREMENTS.md §7). */

const keyPattern = /^[a-z0-9][a-z0-9._:/-]*$/i;

export const setupStepSchema = z.union([
  z.object({ localStorage: z.record(z.string(), z.string()) }).strict(),
  z.object({ sessionStorage: z.record(z.string(), z.string()) }).strict(),
  z.object({ cookies: z.array(z.object({ name: z.string(), value: z.string(), path: z.string().optional() })) }).strict(),
  z.object({ goto: z.string() }).strict(),
  z.object({ click: z.string() }).strict(),
  z.object({ fill: z.string(), value: z.string() }).strict(),
  z.object({ press: z.string() }).strict(),
  z.object({ waitFor: z.string() }).strict(),
  z.object({ waitMs: z.number().int().min(0).max(30000) }).strict(),
  z.object({ evaluate: z.string().max(2000) }).strict(),
]);
export type SetupStep = z.infer<typeof setupStepSchema>;

export const connectionKind = z.enum(["navigate", "back", "modal", "redirect"]);

export const specScreenSchema = z
  .object({
    key: z.string().min(1).max(200).regex(keyPattern, "Use letters, numbers and . _ : / -"),
    title: z.string().min(1).max(160),
    route: z.string().max(500).optional(),
    url: z.string().max(2000).optional(),
    state: z.string().max(200).optional(),
    section: z.string().max(60).optional(),
    does: z.string().max(4000).optional(),
    notes: z.string().max(8000).optional(),
    source: z.string().max(500).optional(),
    setup: z.array(setupStepSchema).max(50).optional(),
    fullPage: z.boolean().optional(),
    skipCapture: z.boolean().optional(),
    timeoutMs: z.number().int().min(1000).max(120000).optional(),
  })
  .strict();

export const specConnectionSchema = z
  .object({
    from: z.string().min(1),
    to: z.string().min(1),
    label: z.string().max(120).optional(),
    kind: connectionKind.optional(),
  })
  .strict();

export const specSchema = z
  .object({
    $schema: z.string().optional(),
    version: z.literal(1),
    project: z.string().min(1).max(80),
    map: z.string().min(1).max(80).default("Sitemap"),
    baseUrl: z.string().regex(/^https?:\/\//i, "Must start with http:// or https://"),
    viewport: z
      .object({ width: z.number().int().min(240).max(3840), height: z.number().int().min(240).max(4000), deviceScaleFactor: z.number().min(1).max(3).optional() })
      .default({ width: 1440, height: 900 }),
    colorScheme: z.enum(["light", "dark", "no-preference"]).optional(),
    defaults: z
      .object({
        waitFor: z.enum(["load", "domcontentloaded", "networkidle"]).optional(),
        timeoutMs: z.number().int().min(1000).max(120000).optional(),
        setup: z.array(setupStepSchema).max(50).optional(),
      })
      .optional(),
    auth: z.object({ storageState: z.string().optional() }).strict().optional(),
    screens: z.array(specScreenSchema).min(1).max(1000),
    connections: z.array(specConnectionSchema).max(5000).default([]),
  })
  .strict();

export type Spec = z.infer<typeof specSchema>;
export type SpecScreen = z.infer<typeof specScreenSchema>;
export type SpecConnection = z.infer<typeof specConnectionSchema>;

export interface SpecProblem {
  path: string;
  problem: string;
}

/** Validate shape and references. Throws SPEC_INVALID with every problem (EC10.4–EC10.6). */
export function parseSpec(input: unknown): Spec {
  const res = specSchema.safeParse(input);
  if (!res.success) {
    const problems: SpecProblem[] = res.error.issues.map((i) => ({ path: i.path.join(".") || "(root)", problem: i.message }));
    // Report reference problems in the same pass, so the agent fixes everything at once.
    const raw = input as { screens?: { key?: unknown }[]; connections?: { from?: unknown; to?: unknown }[] } | null;
    if (Array.isArray(raw?.screens)) problems.push(...refProblems(raw.screens.map((s) => String(s?.key ?? "")), Array.isArray(raw.connections) ? raw.connections : []));
    throw new CartographError("SPEC_INVALID", { details: problems });
  }
  const spec = res.data;
  const problems: SpecProblem[] = [];
  const seen = new Map<string, number>();
  spec.screens.forEach((s, i) => {
    const prev = seen.get(s.key);
    if (prev !== undefined) problems.push({ path: `screens.${i}.key`, problem: `Duplicate key "${s.key}" (also screens.${prev}.key)` });
    else seen.set(s.key, i);
    if (!s.url && !s.route && !s.skipCapture) problems.push({ path: `screens.${i}`, problem: "Needs url or route to be captured (or set skipCapture: true)" });
  });
  spec.connections.forEach((c, i) => {
    if (!seen.has(c.from)) problems.push({ path: `connections.${i}.from`, problem: `Unknown screen key "${c.from}"` });
    if (!seen.has(c.to)) problems.push({ path: `connections.${i}.to`, problem: `Unknown screen key "${c.to}"` });
    if (c.from === c.to && !["redirect", "back"].includes(c.kind ?? "navigate"))
      problems.push({ path: `connections.${i}`, problem: "A screen can only point to itself as a redirect or back arrow" });
  });
  if (problems.length) throw new CartographError("SPEC_INVALID", { details: problems });
  return spec;
}

function refProblems(keys: string[], connections: { from?: unknown; to?: unknown }[]): SpecProblem[] {
  const out: SpecProblem[] = [];
  const first = new Map<string, number>();
  keys.forEach((k, i) => {
    if (!k) return;
    if (first.has(k)) out.push({ path: `screens.${i}.key`, problem: `Duplicate key "${k}" (also screens.${first.get(k)}.key)` });
    else first.set(k, i);
  });
  connections.forEach((c, i) => {
    for (const end of ["from", "to"] as const) {
      const v = c?.[end];
      if (typeof v === "string" && !first.has(v)) out.push({ path: `connections.${i}.${end}`, problem: `Unknown screen key "${v}"` });
    }
  });
  return out;
}

/** Turn ${VAR} references into env values so secrets never live in the spec (EC10.17). */
export function expandEnv(value: string, env: Record<string, string | undefined>): string {
  return value.replace(/\$\{([A-Z0-9_]+)\}/g, (_, name: string) => {
    const v = env[name];
    if (v === undefined) throw new CartographError("SPEC_INVALID", { details: [{ path: "env", problem: `Environment variable ${name} is not set` }] });
    return v;
  });
}
