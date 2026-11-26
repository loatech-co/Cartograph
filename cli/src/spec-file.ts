import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { CartographError } from "../../shared/errors";
import { parseSpec, type Spec } from "../../shared/spec";

export const specPath = (root: string, file?: string) => resolve(root, file ?? "cartograph.json");

export async function readSpec(root: string, file?: string): Promise<{ path: string; spec: Spec }> {
  const path = specPath(root, file);
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "EACCES") throw new CartographError("REPO_NOT_ACCESSIBLE", { details: { path } });
    throw new CartographError("SPEC_INVALID", { message: `No spec at ${path}.`, hint: "Write one with write_spec (or cartograph init) first.", details: [{ path: "(file)", problem: "not found" }] });
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (e) {
    throw new CartographError("SPEC_INVALID", { details: [{ path: "(file)", problem: `Not valid JSON: ${(e as Error).message}` }] });
  }
  return { path, spec: parseSpec(json) };
}

/** Validate before writing so a broken spec never lands in the repo. */
export async function writeSpec(root: string, content: unknown, file?: string) {
  const spec = parseSpec(typeof content === "string" ? JSON.parse(content) : content);
  const path = specPath(root, file);
  try {
    await writeFile(path, JSON.stringify({ $schema: "https://cartograph.app/schema/v1.json", ...spec }, null, 2) + "\n");
  } catch {
    throw new CartographError("REPO_NOT_ACCESSIBLE", { message: `Can't write ${path}.`, details: { path } });
  }
  return { path, screens: spec.screens.length, connections: spec.connections.length };
}

export const runsDir = (root: string) => join(resolve(root), ".cartograph", "runs");
