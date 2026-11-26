import type { Metadata } from "next";
import Link from "next/link";
import { getAdminClient } from "@/lib/supabase/admin";
import { loadMapContent } from "@/lib/domain/load-map";
import { resolveShare } from "@/lib/domain/share";
import { MapEditor } from "@/components/canvas/map-editor";
import { Logo } from "@/components/brand/logo";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Shared map", robots: { index: false, follow: false } };

export default async function SharePage({ params, searchParams }: PageProps<"/share/[token]">) {
  const { token } = await params;
  const screenParam = (await searchParams).screen;
  const shared = await resolveShare(token);
  if (!shared) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg p-6 text-center">
        <Logo />
        <h1 className="mt-6 text-xl font-semibold tracking-[-0.02em]">This link no longer works</h1>
        <p className="max-w-sm text-sm text-muted">It was revoked or it expired. Ask whoever shared it for a new one.</p>
        <Link href="/" className="mt-2 text-sm font-medium underline underline-offset-4">Go to Cartograph</Link>
      </div>
    );
  }
  const content = await loadMapContent(getAdminClient(), shared.map.id, { comments: false });
  // EC9.2: no notes, no comments, no members in a public view.
  const screens = content.screens.map((s) => ({ ...s, notes: null }));
  return (
    <MapEditor
      map={shared.map}
      project={shared.project}
      mode="share"
      screens={screens}
      connections={content.connections}
      urls={content.urls}
      comments={{}}
      members={{}}
      siteUrl={env.siteUrl}
      shareToken={token}
      initialScreen={typeof screenParam === "string" ? screenParam : undefined}
    />
  );
}
