import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { getAdminClient } from "@/lib/supabase/admin";
import { joinOnSignIn } from "@/lib/shared-auth";

/** Email links (confirm, magic link, reset) land here with a PKCE code (EC1.4). */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      await joinOnSignIn(getAdminClient(), data.user, () => supabase.rpc("ensure_member"));
      await supabase.rpc("accept_my_invites");
      return NextResponse.redirect(new URL(next, url.origin));
    }
  }
  return NextResponse.redirect(new URL("/login?error=link", url.origin));
}
