import { z } from "zod";
import { ok, readJson, withToken } from "@/lib/api/respond";
import { requireMapRole } from "@/lib/domain/authorize";
import { requestUploads } from "@/lib/domain/maps";

const body = z.object({
  files: z
    .array(z.object({ key: z.string().min(1).max(200), kind: z.enum(["viewport", "full"]), contentType: z.enum(["image/png", "image/jpeg", "image/webp"]) }))
    .min(1)
    .max(200),
});

/** Signed upload URLs: images go straight to Storage, never through this API (EC12.2). */
export const POST = withToken<{ mapId: string }>(async ({ req, userId, params }) => {
  const { map } = await requireMapRole(userId, params.mapId, "editor", { write: true });
  const { files } = body.parse(await readJson(req));
  return ok({ uploads: await requestUploads(map.project_id, map.id, files) });
});
