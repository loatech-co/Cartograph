import "server-only";
import { z } from "zod";
import { CartographError } from "@/shared/errors";
import { getAdminClient } from "@/lib/supabase/admin";
import { baseUrlProblem, normalizeBaseUrl, slugify, uniqueSlug } from "@/lib/slug";

export const projectInput = z.object({
  name: z.string().trim().min(1, "Give the project a name.").max(80),
  baseUrl: z.string().trim().max(500).nullish(),
  description: z.string().trim().max(500).nullish(),
});

export const mapInput = z.object({
  name: z.string().trim().max(80).nullish(),
  description: z.string().trim().max(500).nullish(),
  source: z.enum(["manual", "repo", "crawl", "file"]).optional(),
});

/** Projects the user belongs to, with their role. */
export async function listProjectsFor(userId: string) {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from("project_members")
    .select("role, projects(id, name, slug, base_url, description, archived_at, updated_at)")
    .eq("user_id", userId);
  if (error) throw error;
  return (data ?? [])
    .filter((r) => r.projects)
    .map((r) => ({ ...(r.projects as unknown as { id: string; name: string; slug: string; base_url: string | null; description: string | null; archived_at: string | null; updated_at: string }), role: r.role }));
}

export async function createProjectFor(userId: string, input: z.infer<typeof projectInput>) {
  const problem = baseUrlProblem(input.baseUrl);
  if (problem) throw new CartographError("VALIDATION_FAILED", { message: problem, details: [{ path: "baseUrl", problem }] });
  const admin = getAdminClient();
  const base = slugify(input.name);
  const { data: taken } = await admin.from("projects").select("slug").eq("created_by", userId).like("slug", `${base}%`);
  const slug = uniqueSlug(base, (taken ?? []).map((t) => t.slug));
  const { data, error } = await admin
    .from("projects")
    .insert({ name: input.name, slug, base_url: normalizeBaseUrl(input.baseUrl), description: input.description || null, created_by: userId })
    .select("id, name, slug, base_url")
    .single();
  if (error) throw error;
  return data;
}

export async function createMapIn(userId: string, projectId: string, input: z.infer<typeof mapInput>) {
  const admin = getAdminClient();
  const { data, error } = await admin
    .from("maps")
    .insert({ project_id: projectId, name: input.name?.trim() || "Untitled map", description: input.description || null, source: input.source ?? "manual", created_by: userId })
    .select("id, name, source, project_id")
    .single();
  if (error) throw error;
  return data;
}

/** Find a project by id, or by exact name among the user's projects (agents usually know the name). */
export async function resolveProject(userId: string, ref: string) {
  const projects = await listProjectsFor(userId);
  const byId = projects.find((p) => p.id === ref);
  if (byId) return byId;
  const byName = projects.filter((p) => p.name.toLowerCase() === ref.toLowerCase() || p.slug === ref.toLowerCase());
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) throw new CartographError("CONFLICT", { message: `More than one project is called "${ref}".`, hint: "Pass the project id instead." });
  throw new CartographError("PROJECT_NOT_FOUND");
}
