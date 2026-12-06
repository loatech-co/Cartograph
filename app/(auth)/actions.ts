"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { env } from "@/lib/env";
import { getAdminClient } from "@/lib/supabase/admin";
import { APP_ID, joinOnSignIn, tagUser } from "@/lib/shared-auth";

export type AuthState = { error?: string; notice?: string; email?: string; canResend?: boolean } | undefined;

const email = z.string().trim().toLowerCase().email("Enter a valid email.");
const password = z.string().min(8, "Use at least 8 characters.").max(72, "Use 72 characters or fewer.");

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return host ? `${proto}://${host}` : env.siteUrl;
}

function friendly(code: string | undefined, message: string): AuthState {
  if (code === "invalid_credentials") return { error: "Email or password is wrong." };
  if (code === "email_not_confirmed") return { error: "Confirm your email first. We sent you a link when you signed up.", canResend: true };
  if (code?.includes("rate_limit") || /rate limit/i.test(message)) return { error: "Too many tries. Wait a minute and try again." };
  if (code === "weak_password") return { error: "Pick a stronger password." };
  if (code === "same_password") return { error: "Use a password you haven't used here before." };
  return { error: "Something went wrong. Try again." };
}

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = z.object({ email, password: z.string().min(1, "Enter your password.") }).safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, email: String(form.get("email") ?? "") };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { ...friendly(error.code, error.message), email: parsed.data.email };
  // Accounts are shared with other Loatech apps: one made elsewhere joins Cartograph here.
  await joinOnSignIn(getAdminClient(), data.user, () => supabase.rpc("ensure_member"));
  await supabase.rpc("accept_my_invites");
  redirect(safeNext(String(form.get("next") ?? "")));
}

export async function sendMagicLink(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = email.safeParse(form.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const next = safeNext(String(form.get("next") ?? ""));
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: { shouldCreateUser: false, emailRedirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  // Same answer whether or not the account exists (EC1.1).
  if (error && (error.code?.includes("rate_limit") || /rate limit/i.test(error.message))) return friendly(error.code, error.message);
  return { notice: `If ${parsed.data} has an account, a sign-in link is on its way.`, email: parsed.data };
}

export async function signUp(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = z.object({ email, password }).safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, email: String(form.get("email") ?? "") };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    // `app` tells the shared auth project (loatech-apps) that this account is Cartograph's.
    options: { data: { app: APP_ID }, emailRedirectTo: `${await origin()}/auth/callback?next=/projects` },
  });
  if (error) return { ...friendly(error.code, error.message), email: parsed.data.email };
  if (data.user && data.user.identities?.length) await tagUser(getAdminClient(), data.user.id);
  // Email confirmation off (local dev): we're already signed in.
  if (data.session) redirect("/projects");
  return { notice: `Check ${parsed.data.email} for a link to confirm your account.`, email: parsed.data.email };
}

export async function resendConfirmation(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = email.safeParse(form.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({ type: "signup", email: parsed.data, options: { emailRedirectTo: `${await origin()}/auth/callback?next=/projects` } });
  if (error) return friendly(error.code, error.message);
  return { notice: "We sent a new confirmation link.", email: parsed.data };
}

export async function requestReset(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = email.safeParse(form.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: `${await origin()}/auth/callback?next=/reset` });
  if (error && (error.code?.includes("rate_limit") || /rate limit/i.test(error.message))) return friendly(error.code, error.message);
  return { notice: `If ${parsed.data} has an account, a reset link is on its way.`, email: parsed.data };
}

export async function setNewPassword(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = z
    .object({ password, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { message: "The passwords don't match.", path: ["confirm"] })
    .safeParse({ password: form.get("password"), confirm: form.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return { error: "This reset link expired. Ask for a new one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return friendly(error.code, error.message);
  redirect("/projects?notice=password-updated");
}

export async function signOut(form?: FormData) {
  const supabase = await createClient();
  const scope = form?.get("scope") === "global" ? "global" : "local";
  await supabase.auth.signOut({ scope });
  redirect("/login");
}

/** One action for both sign-in modes, picked by the hidden "mode" field. */
export async function signInAny(state: AuthState, form: FormData): Promise<AuthState> {
  return form.get("mode") === "link" ? sendMagicLink(state, form) : signIn(state, form);
}
