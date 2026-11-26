import { z } from "zod";
import { ok, readJson, withToken } from "@/lib/api/respond";
import { requireMapRole } from "@/lib/domain/authorize";
import { beginSync } from "@/lib/domain/maps";

const body = z.object({ source: z.enum(["repo", "crawl", "file", "manual"]).default("repo") });

/** Start a sync: takes the map lock (EC10.14) and returns a run id. */
export const POST = withToken<{ mapId: string }>(async ({ req, userId, params }) => {
  const { map } = await requireMapRole(userId, params.mapId, "editor", { write: true });
  const { source } = body.parse(await readJson(req));
  return ok(await beginSync(userId, map.id, source), 201);
});
