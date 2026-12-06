"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { getAdminClient } from "@/lib/supabase/admin";
import { requireMapRole, requireProjectRole } from "@/lib/domain/authorize";
import { createMapIn, createProjectFor, projectInput } from "@/lib/domain/projects";
import { generateToken, MAX_ACTIVE_TOKENS, randomShareToken } from "@/lib/domain/tokens";
import { createVersion, restoreVersion } from "@/lib/domain/maps";
import { removeCapturePrefix } from "@/lib/domain/storage";
import { baseUrlProblem, normalizeBaseUrl } from "@/lib/slug";
import { toCartographError } from "@/lib/api/respond";
import { env } from "@/lib/env";
import { untagUser } from "@/lib/shared-auth";
import { createClient } from "@/lib/supabase/server";

export type ActionResult<T = unknown> = { ok: true; data?: T; message?: string } | { ok: false; error: string; field?: string };

async function run<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    // redirect() throws; let Next handle it.
    if ((e as { digest?: string })?.digest?.startsWith("NEXT_REDIRECT")) throw e;
    const err = toCartographError(e);
    return { ok: false, error: err.message };
  }
}

// ───────────────────────────── projects ─────────────────────────────

export async function createProject(_: unknown, form: FormData): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const { user } = await requireUser();
    const parsed = projectInput.safeParse({ name: form.get("name"), baseUrl: form.get("baseUrl") || null, description: form.get("description") || null });
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, field: String(parsed.error.issues[0].path[0]) };
    const problem = baseUrlProblem(parsed.data.baseUrl);
    if (problem) return { ok: false, error: problem, field: "baseUrl" };
    const project = await createProjectFor(user.id, parsed.data);
    const map = await createMapIn(user.id, project.id, { name: "Sitemap" });
    redirect(`/projects/${project.id}?new=${map.id}`);
  });
}

export async function updateProject(projectId: string, _: unknown, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    await requireProjectRole(user.id, projectId, "owner");
    const parsed = projectInput.safeParse({ name: form.get("name"), baseUrl: form.get("baseUrl") || null, description: form.get("description") || null });
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, field: String(parsed.error.issues[0].path[0]) };
    const problem = baseUrlProblem(parsed.data.baseUrl);
    if (problem) return { ok: false, error: problem, field: "baseUrl" };
    const { error } = await getAdminClient()
      .from("projects")
      .update({ name: parsed.data.name, base_url: normalizeBaseUrl(parsed.data.baseUrl), description: parsed.data.description || null })
      .eq("id", projectId);
    if (error) throw error;
    revalidatePath(`/projects/${projectId}`, "layout");
    return { ok: true, message: "Saved." };
  });
}

export async function setArchived(projectId: string, archived: boolean): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    await requireProjectRole(user.id, projectId, "owner");
    const { error } = await getAdminClient().from("projects").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", projectId);
    if (error) throw error;
    revalidatePath("/projects", "layout");
    return { ok: true, message: archived ? "Project archived. It's read-only now." : "Project restored." };
  });
}

export async function deleteProject(projectId: string, confirmName: string): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    const { project } = await requireProjectRole(user.id, projectId, "owner");
    if (confirmName.trim() !== project.name) return { ok: false, error: "Type the project name exactly to confirm.", field: "confirm" };
    await removeCapturePrefix(projectId);
    const { error } = await getAdminClient().from("projects").delete().eq("id", projectId);
    if (error) throw error;
    revalidatePath("/projects");
    redirect("/projects?notice=project-deleted");
  });
}

// ───────────────────────────── members ─────────────────────────────

const inviteInput = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email."), role: z.enum(["editor", "viewer"]) });

export async function inviteMember(projectId: string, _: unknown, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    await requireProjectRole(user.id, projectId, "owner", { write: true });
    const parsed = inviteInput.safeParse({ email: form.get("email"), role: form.get("role") });
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, field: "email" };
    const admin = getAdminClient();
    const { data: profile } = await admin.from("profiles").select("id").ilike("email", parsed.data.email).maybeSingle();
    if (profile) {
      const { data: existing } = await admin.from("project_members").select("user_id").eq("project_id", projectId).eq("user_id", profile.id).maybeSingle();
      if (existing) return { ok: false, error: "That person is already a member.", field: "email" };
      const { error } = await admin.from("project_members").insert({ project_id: projectId, user_id: profile.id, role: parsed.data.role });
      if (error) throw error;
      revalidatePath(`/projects/${projectId}/members`);
      return { ok: true, message: `${parsed.data.email} now has access.` };
    }
    const { error } = await admin.from("project_invites").insert({ project_id: projectId, email: parsed.data.email, role: parsed.data.role, invited_by: user.id });
    if (error?.code === "23505") return { ok: false, error: "There's already a pending invite for that email.", field: "email" };
    if (error) throw error;
    revalidatePath(`/projects/${projectId}/members`);
    return { ok: true, message: `${parsed.data.email} gets access when they sign up with this email. Send them the sign-up link below.` };
  });
}

export async function changeRole(projectId: string, userId: string, role: "owner" | "editor" | "viewer"): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    await requireProjectRole(user.id, projectId, "owner");
    const { error } = await getAdminClient().from("project_members").update({ role }).eq("project_id", projectId).eq("user_id", userId);
    if (error) throw error;
    revalidatePath(`/projects/${projectId}/members`);
    return { ok: true, message: "Role updated." };
  });
}

export async function removeMember(projectId: string, userId: string): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    if (userId !== user.id) await requireProjectRole(user.id, projectId, "owner");
    else await requireProjectRole(user.id, projectId, "viewer");
    const { error } = await getAdminClient().from("project_members").delete().eq("project_id", projectId).eq("user_id", userId);
    if (error) throw error;
    if (userId === user.id) redirect("/projects?notice=left-project");
    revalidatePath(`/projects/${projectId}/members`);
    return { ok: true, message: "Member removed." };
  });
}

export async function cancelInvite(projectId: string, inviteId: string): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    await requireProjectRole(user.id, projectId, "owner");
    await getAdminClient().from("project_invites").delete().eq("id", inviteId).eq("project_id", projectId);
    revalidatePath(`/projects/${projectId}/members`);
    return { ok: true, message: "Invite canceled." };
  });
}

// ───────────────────────────── maps ─────────────────────────────

export async function createMap(projectId: string, _: unknown, form: FormData): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const { user } = await requireUser();
    await requireProjectRole(user.id, projectId, "editor", { write: true });
    const map = await createMapIn(user.id, projectId, { name: String(form.get("name") ?? "") });
    redirect(`/maps/${map.id}`);
  });
}

export async function renameMap(mapId: string, name: string): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    await requireMapRole(user.id, mapId, "editor", { write: true });
    const clean = name.trim().slice(0, 80) || "Untitled map";
    const { error } = await getAdminClient().from("maps").update({ name: clean }).eq("id", mapId);
    if (error) throw error;
    return { ok: true };
  });
}

export async function duplicateMap(mapId: string): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const { user } = await requireUser();
    const { map } = await requireMapRole(user.id, mapId, "editor", { write: true });
    const admin = getAdminClient();
    const copy = await createMapIn(user.id, map.project_id, { name: `${map.name} copy`.slice(0, 80), description: map.description, source: map.source });
    const { data: screens } = await admin.from("screens").select("*").eq("map_id", mapId);
    const idMap = new Map<string, string>();
    if (screens?.length) {
      const { data: inserted, error } = await admin
        .from("screens")
        .insert(screens.map(({ id: _id, created_at: _c, updated_at: _u, ...s }) => ({ ...s, map_id: copy.id })))
        .select("id, key");
      if (error) throw error;
      const byKey = new Map(inserted.map((s) => [s.key, s.id]));
      for (const s of screens) idMap.set(s.id, byKey.get(s.key)!);
      const { data: conns } = await admin.from("connections").select("source_id, target_id, label, kind").eq("map_id", mapId);
      if (conns?.length) {
        const { error: ce } = await admin.from("connections").insert(conns.map((c) => ({ ...c, map_id: copy.id, project_id: map.project_id, source_id: idMap.get(c.source_id)!, target_id: idMap.get(c.target_id)! })));
        if (ce) throw ce;
      }
    }
    revalidatePath(`/projects/${map.project_id}`);
    return { ok: true, data: { id: copy.id }, message: "Map duplicated." };
  });
}

export async function deleteMap(mapId: string): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    const { map } = await requireMapRole(user.id, mapId, "editor", { write: true });
    // Duplicated maps share capture paths with their source (EC4.2): keep the folder if another map still uses it.
    const prefix = `${map.project_id}/${map.id}/`;
    const { count } = await getAdminClient()
      .from("screens")
      .select("id", { count: "exact", head: true })
      .eq("project_id", map.project_id)
      .neq("map_id", map.id)
      .or(`capture->>viewport.like.${prefix}*,capture->>full.like.${prefix}*`);
    if (!count) await removeCapturePrefix(prefix);
    const { error } = await getAdminClient().from("maps").delete().eq("id", mapId);
    if (error) throw error;
    revalidatePath(`/projects/${map.project_id}`);
    return { ok: true, message: "Map deleted." };
  });
}

// ───────────────────────────── versions & sharing ─────────────────────────────

export async function saveVersion(mapId: string, label: string): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    await requireMapRole(user.id, mapId, "editor", { write: true });
    await createVersion({ mapId, userId: user.id, label: label.trim().slice(0, 120) || "Saved version", source: "manual", auto: false });
    return { ok: true, message: "Version saved." };
  });
}

export async function restoreMapVersion(mapId: string, versionId: string): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    const { map } = await requireMapRole(user.id, mapId, "editor", { write: true });
    await restoreVersion({ userId: user.id, projectId: map.project_id, mapId, versionId });
    return { ok: true, message: "Version restored. The previous state was saved as a version." };
  });
}

export async function createShareLink(mapId: string, days: number | null): Promise<ActionResult<{ url: string }>> {
  return run(async () => {
    const { user } = await requireUser();
    await requireMapRole(user.id, mapId, "editor", { write: true });
    const token = randomShareToken();
    const expires = days ? new Date(Date.now() + days * 86400000).toISOString() : null;
    const { error } = await getAdminClient().from("share_links").insert({ map_id: mapId, project_id: "00000000-0000-0000-0000-000000000000", token, created_by: user.id, expires_at: expires });
    if (error) throw error;
    return { ok: true, data: { url: `${env.siteUrl}/share/${token}` } };
  });
}

export async function revokeShareLink(mapId: string, linkId: string): Promise<ActionResult> {
  return run(async () => {
    const { user } = await requireUser();
    await requireMapRole(user.id, mapId, "editor");
    await getAdminClient().from("share_links").update({ revoked_at: new Date().toISOString() }).eq("id", linkId).eq("map_id", mapId);
    return { ok: true, message: "Link revoked." };
  });
}

// ───────────────────────────── account & tokens ─────────────────────────────

export async function updateProfile(_: unknown, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { supabase, user } = await requireUser();
    const name = String(form.get("displayName") ?? "").trim().slice(0, 80);
    const { error } = await supabase.from("profiles").update({ display_name: name || null }).eq("id", user.id);
    if (error) throw error;
    revalidatePath("/", "layout");
    return { ok: true, message: "Saved." };
  });
}

export async function changePassword(_: unknown, form: FormData): Promise<ActionResult> {
  return run(async () => {
    const { supabase } = await requireUser();
    const pw = String(form.get("password") ?? "");
    if (pw.length < 8) return { ok: false, error: "Use at least 8 characters.", field: "password" };
    if (pw !== String(form.get("confirm") ?? "")) return { ok: false, error: "The passwords don't match.", field: "confirm" };
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) return { ok: false, error: error.code === "same_password" ? "Use a password you haven't used here before." : "Couldn't change the password. Try again.", field: "password" };
    return { ok: true, message: "Password changed." };
  });
}

export async function createApiToken(_: unknown, form: FormData): Promise<ActionResult<{ token: string }>> {
  return run(async () => {
    const { user } = await requireUser();
    const name = String(form.get("name") ?? "").trim().slice(0, 60);
    if (!name) return { ok: false, error: "Give the token a name, like “Claude Code on my laptop”.", field: "name" };
    const admin = getAdminClient();
    const { count } = await admin.from("api_tokens").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("revoked_at", null);
    if ((count ?? 0) >= MAX_ACTIVE_TOKENS) return { ok: false, error: `You can have ${MAX_ACTIVE_TOKENS} active tokens. Revoke one first.` };
    const days = Number(form.get("expires") ?? 0);
    const t = generateToken();
    const { error } = await admin.from("api_tokens").insert({ user_id: user.id, name, prefix: t.prefix, token_hash: t.hash, expires_at: days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null });
    if (error) throw error;
    revalidatePath("/settings/tokens");
    return { ok: true, data: { token: t.token } };
  });
}

export async function revokeApiToken(tokenId: string): Promise<ActionResult> {
  return run(async () => {
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("api_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", tokenId).eq("user_id", user.id);
    if (error) throw error;
    revalidatePath("/settings/tokens");
    return { ok: true, message: "Token revoked. Agents using it stop working right away." };
  });
}

/** EC2.1 / EC2.2: blocked while you own shared projects; otherwise everything you own goes. */
export async function deleteAccount(confirm: string): Promise<ActionResult<{ blockers: string[] }>> {
  return run(async () => {
    const { user, profile } = await requireUser();
    if (confirm.trim().toLowerCase() !== profile.email.toLowerCase()) return { ok: false, error: "Type your email exactly to confirm.", field: "confirm" };
    const admin = getAdminClient();
    const { data: owned } = await admin.from("project_members").select("project_id, projects(name)").eq("user_id", user.id).eq("role", "owner");
    const blockers: string[] = [];
    const solo: string[] = [];
    for (const o of owned ?? []) {
      const { data: members } = await admin.from("project_members").select("user_id, role").eq("project_id", o.project_id);
      const otherOwners = (members ?? []).filter((m) => m.user_id !== user.id && m.role === "owner").length;
      const others = (members ?? []).filter((m) => m.user_id !== user.id).length;
      if (others > 0 && otherOwners === 0) blockers.push((o.projects as unknown as { name: string })?.name ?? o.project_id);
      else if (others === 0) solo.push(o.project_id);
    }
    if (blockers.length) return { ok: false, error: `You're the only owner of ${blockers.join(", ")}. In each project's Members tab, make someone else an owner or delete the project first.` };
    for (const id of solo) {
      await removeCapturePrefix(id);
      await admin.from("projects").delete().eq("id", id);
    }
    // The auth user is shared with other Loatech apps: delete it only when Cartograph is its last app,
    // otherwise remove just Cartograph's rows and keep the account for the others.
    if (await untagUser(admin, user.id)) {
      const { error } = await admin.auth.admin.deleteUser(user.id);
      if (error) throw error;
    } else {
      for (const step of [
        admin.from("project_members").delete().eq("user_id", user.id),
        admin.from("api_tokens").delete().eq("user_id", user.id),
        admin.from("profiles").delete().eq("id", user.id),
      ]) {
        const { error } = await step;
        if (error) throw error;
      }
      const supabase = await createClient();
      await supabase.auth.signOut({ scope: "global" });
    }
    redirect("/login?notice=account-deleted");
  });
}
