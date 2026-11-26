import "server-only";
import type { ConnectionRow, ScreenRow } from "@/shared/types";
import type { createClient } from "@/lib/supabase/server";
import type { getAdminClient } from "@/lib/supabase/admin";

type Client = Awaited<ReturnType<typeof createClient>> | ReturnType<typeof getAdminClient>;

/** Screens, arrows, signed capture URLs and open comment counts for one map. */
export async function loadMapContent(client: Client, mapId: string, opts: { comments: boolean }) {
  const [{ data: screens }, { data: connections }] = await Promise.all([
    client.from("screens").select("*").eq("map_id", mapId).order("created_at"),
    client.from("connections").select("id, map_id, source_id, target_id, label, kind").eq("map_id", mapId),
  ]);
  const rows = (screens ?? []) as unknown as ScreenRow[];
  const paths = rows.flatMap((s) => [s.capture?.viewport, s.capture?.full]).filter((p): p is string => !!p);
  const urls: Record<string, string> = {};
  for (let i = 0; i < paths.length; i += 500) {
    const { data } = await client.storage.from("captures").createSignedUrls(paths.slice(i, i + 500), 3600);
    for (const d of data ?? []) if (d.path && d.signedUrl) urls[d.path] = d.signedUrl;
  }
  const comments: Record<string, number> = {};
  if (opts.comments) {
    const { data } = await client.from("comments").select("screen_id").eq("map_id", mapId).is("resolved_at", null);
    for (const c of data ?? []) comments[c.screen_id] = (comments[c.screen_id] ?? 0) + 1;
  }
  return { screens: rows, connections: (connections ?? []) as ConnectionRow[], urls, comments };
}
