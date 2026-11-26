import "server-only";
import { getAdminClient } from "@/lib/supabase/admin";

/** Valid, unrevoked, unexpired share link → its map (EC9.1). */
export async function resolveShare(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const admin = getAdminClient();
  const { data: link } = await admin.from("share_links").select("map_id, expires_at, revoked_at").eq("token", token).maybeSingle();
  if (!link || link.revoked_at || (link.expires_at && new Date(link.expires_at) < new Date())) return null;
  const { data: map } = await admin.from("maps").select("id, name, project_id").eq("id", link.map_id).maybeSingle();
  if (!map) return null;
  const { data: project } = await admin.from("projects").select("id, name, base_url").eq("id", map.project_id).maybeSingle();
  if (!project) return null;
  return { map, project };
}
