import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";

/**
 * Cartograph shares its Supabase project (loatech-apps) and its auth users with other Loatech apps,
 * one schema each. Each user's apps are listed in app_metadata.apps, which only the service role can
 * write. Rules every app follows:
 *   - sign-up sends options.data.app (the app's DB trigger creates its profile) and then tags the user;
 *   - every sign-in tags the user and makes sure the app's profile exists (accounts made elsewhere);
 *   - deleting an account deletes the auth user only when no other app lists it.
 */
export const APP_ID = "cartograph";
export const DB_SCHEMA = "cartograph";

// Auth admin calls don't depend on the Database type, so any client shape works here.
type Admin = Pick<SupabaseClient, "auth">;

function appsOf(user: Pick<User, "app_metadata">): string[] {
  const apps = user.app_metadata?.apps;
  return Array.isArray(apps) ? apps.filter((a): a is string => typeof a === "string") : [];
}

/** Adds Cartograph to the user's apps (no-op when it's already there). */
export async function tagUser(admin: Admin, userId: string) {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user) throw error ?? new Error("user_not_found");
  const apps = appsOf(data.user);
  if (apps.includes(APP_ID)) return;
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, { app_metadata: { apps: [...apps, APP_ID] } });
  if (updateError) throw updateError;
}

/**
 * After any sign-in. `user` is the session user; `ensureMember` creates the Cartograph profile for an
 * account made in another app.
 */
export async function joinOnSignIn(admin: Admin, user: Pick<User, "id" | "app_metadata">, ensureMember: () => PromiseLike<unknown>) {
  if (appsOf(user).includes(APP_ID)) return;
  await ensureMember();
  await tagUser(admin, user.id);
}

/**
 * Removes Cartograph from the user. Returns true when the auth user may be deleted (Cartograph was its
 * last app); otherwise the user keeps its account for the other apps and only Cartograph data goes.
 */
export async function untagUser(admin: Admin, userId: string): Promise<boolean> {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user) throw error ?? new Error("user_not_found");
  const others = appsOf(data.user).filter((a) => a !== APP_ID);
  if (others.length === 0) return true;
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, { app_metadata: { apps: others } });
  if (updateError) throw updateError;
  return false;
}
