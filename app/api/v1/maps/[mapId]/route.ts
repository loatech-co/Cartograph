import { ok, withToken } from "@/lib/api/respond";
import { requireMapRole } from "@/lib/domain/authorize";
import { getMapContent } from "@/lib/domain/maps";

export const GET = withToken<{ mapId: string }>(async ({ userId, params }) => {
  const { map, role } = await requireMapRole(userId, params.mapId, "viewer");
  const content = await getMapContent(map.id);
  return ok({ map: { id: map.id, name: map.name, project_id: map.project_id, source: map.source, last_synced_at: map.last_synced_at }, role, ...content });
});
