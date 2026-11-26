import "server-only";
import { CartographError } from "@/shared/errors";
import type { Role } from "@/shared/types";
import { getAdminClient } from "@/lib/supabase/admin";

const rank: Record<Role, number> = { viewer: 1, editor: 2, owner: 3 };

/**
 * Authorization for service-role code paths (API tokens, MCP). Mirrors the RLS helpers
 * has_role / can_write in the migration so both paths enforce the same rules.
 */
export async function requireProjectRole(userId: string, projectId: string, min: Role, opts: { write?: boolean } = {}) {
  const admin = getAdminClient();
  const { data: project, error } = await admin.from("projects").select("id, name, archived_at, base_url").eq("id", projectId).maybeSingle();
  if (error) throw new CartographError("VALIDATION_FAILED", { message: "That project id isn't valid." });
  if (!project) throw new CartographError("PROJECT_NOT_FOUND");
  const { data: member } = await admin.from("project_members").select("role").eq("project_id", projectId).eq("user_id", userId).maybeSingle();
  // Not a member looks the same as missing, so ids can't be probed.
  if (!member) throw new CartographError("PROJECT_NOT_FOUND");
  if (rank[member.role as Role] < rank[min]) throw new CartographError("FORBIDDEN");
  if (opts.write && project.archived_at) throw new CartographError("PROJECT_ARCHIVED");
  return { project, role: member.role as Role };
}

export async function requireMapRole(userId: string, mapId: string, min: Role, opts: { write?: boolean } = {}) {
  const admin = getAdminClient();
  const { data: map, error } = await admin.from("maps").select("*").eq("id", mapId).maybeSingle();
  if (error) throw new CartographError("VALIDATION_FAILED", { message: "That map id isn't valid." });
  if (!map) throw new CartographError("MAP_NOT_FOUND");
  try {
    const res = await requireProjectRole(userId, map.project_id, min, opts);
    return { map, ...res };
  } catch (e) {
    if (e instanceof CartographError && e.code === "PROJECT_NOT_FOUND") throw new CartographError("MAP_NOT_FOUND");
    throw e;
  }
}
