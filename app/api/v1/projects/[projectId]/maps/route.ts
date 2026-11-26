import { ok, readJson, withToken } from "@/lib/api/respond";
import { requireProjectRole } from "@/lib/domain/authorize";
import { createMapIn, mapInput } from "@/lib/domain/projects";
import { getAdminClient } from "@/lib/supabase/admin";

type P = { projectId: string };

export const GET = withToken<P>(async ({ userId, params }) => {
  await requireProjectRole(userId, params.projectId, "viewer");
  const { data, error } = await getAdminClient()
    .from("maps")
    .select("id, name, source, description, last_synced_at, updated_at")
    .eq("project_id", params.projectId)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return ok({ maps: data });
});

export const POST = withToken<P>(async ({ req, userId, params }) => {
  await requireProjectRole(userId, params.projectId, "editor", { write: true });
  const input = mapInput.parse(await readJson(req));
  return ok({ map: await createMapIn(userId, params.projectId, input) }, 201);
});
