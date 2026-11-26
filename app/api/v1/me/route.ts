import { ok, withToken } from "@/lib/api/respond";
import { getAdminClient } from "@/lib/supabase/admin";
import { listProjectsFor } from "@/lib/domain/projects";

export const GET = withToken<object>(async ({ userId }) => {
  const { data: profile } = await getAdminClient().from("profiles").select("id, email, display_name").eq("id", userId).maybeSingle();
  return ok({ user: profile, projects: await listProjectsFor(userId) });
});
