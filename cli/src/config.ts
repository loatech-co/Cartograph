import { mkdir, readFile, writeFile, chmod } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { CartographError } from "../../shared/errors";

const DIR = join(homedir(), ".cartograph");
const FILE = join(DIR, "config.json");

type Stored = { url?: string; token?: string };

async function readStored(): Promise<Stored> {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as Stored;
  } catch {
    return {};
  }
}

/** Env wins over ~/.cartograph/config.json, so agents can be configured per project. */
export async function getConfig(opts: { requireToken?: boolean } = {}) {
  const stored = await readStored();
  const url = (process.env.CARTOGRAPH_URL ?? stored.url ?? "http://localhost:3100").replace(/\/$/, "");
  const token = process.env.CARTOGRAPH_TOKEN ?? stored.token;
  if (opts.requireToken !== false && !token) throw new CartographError("AUTH_REQUIRED");
  return { url, token: token ?? "" };
}

export async function saveConfig(next: Stored) {
  await mkdir(DIR, { recursive: true });
  const merged = { ...(await readStored()), ...next };
  await writeFile(FILE, JSON.stringify(merged, null, 2));
  await chmod(FILE, 0o600);
  return FILE;
}
