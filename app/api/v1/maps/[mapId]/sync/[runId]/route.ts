import { z } from "zod";
import { connectionInputSchema, screenInputSchema } from "@/shared/types";
import { ok, readJson, withToken } from "@/lib/api/respond";
import { requireMapRole } from "@/lib/domain/authorize";
import { finishSync } from "@/lib/domain/maps";

const body = z.object({
  source: z.enum(["repo", "crawl", "file", "manual"]).default("repo"),
  screens: z.array(screenInputSchema).max(1000),
  connections: z.array(connectionInputSchema).max(5000).default([]),
  prune: z.boolean().default(false),
  errors: z.array(z.object({ key: z.string().optional(), code: z.string(), message: z.string() })).max(1000).optional(),
});

/** Finish a sync: upsert content, version it, release the lock. */
export const POST = withToken<{ mapId: string; runId: string }>(async ({ req, userId, params }) => {
  const { map } = await requireMapRole(userId, params.mapId, "editor", { write: true });
  const input = body.parse(await readJson(req));
  return ok(await finishSync({ userId, projectId: map.project_id, mapId: map.id, runId: params.runId, ...input }));
});
