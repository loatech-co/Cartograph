import { toPng } from "html-to-image";
import { getNodesBounds, getViewportForBounds, type Node } from "@xyflow/react";
import type { ConnectionRow, ScreenRow } from "@/shared/types";

function download(name: string, data: string | Blob, type = "text/plain") {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const safe = (s: string) => s.replace(/[^a-z0-9-_]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "map";

export function exportJson(mapName: string, screens: ScreenRow[], connections: ConnectionRow[]) {
  const keyOf = new Map(screens.map((s) => [s.id, s.key]));
  const doc = {
    version: 1,
    map: mapName,
    exportedAt: new Date().toISOString(),
    screens: screens.map((s) => ({ key: s.key, title: s.title, route: s.route, url: s.url, state: s.state, section: s.section, does: s.does, status: s.status, x: s.x, y: s.y })),
    connections: connections.map((c) => ({ from: keyOf.get(c.source_id), to: keyOf.get(c.target_id), label: c.label, kind: c.kind })),
  };
  download(`${safe(mapName)}.json`, JSON.stringify(doc, null, 2), "application/json");
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Neutralize spreadsheet formulas.
  const guarded = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
};

export function exportCsv(mapName: string, screens: ScreenRow[], connections: ConnectionRow[]) {
  const outs = new Map<string, number>();
  const ins = new Map<string, number>();
  for (const c of connections) {
    outs.set(c.source_id, (outs.get(c.source_id) ?? 0) + 1);
    ins.set(c.target_id, (ins.get(c.target_id) ?? 0) + 1);
  }
  const rows = [["key", "title", "route", "url", "state", "section", "what the user does", "status", "incoming", "outgoing"]];
  for (const s of screens) rows.push([s.key, s.title, s.route ?? "", s.url ?? "", s.state ?? "", s.section ?? "", s.does ?? "", s.status, String(ins.get(s.id) ?? 0), String(outs.get(s.id) ?? 0)]);
  download(`${safe(mapName)}.csv`, rows.map((r) => r.map(csvCell).join(",")).join("\n"), "text/csv");
}

/** EC9.3: only absolute URLs, one entry per URL. */
export function exportSitemapXml(mapName: string, screens: ScreenRow[], baseUrl: string | null) {
  const urls = new Set<string>();
  for (const s of screens) {
    const raw = s.capture?.finalUrl ?? s.url ?? null;
    if (!raw) continue;
    try {
      const u = new URL(raw, baseUrl ?? undefined);
      if (u.protocol === "http:" || u.protocol === "https:") urls.add(u.toString());
    } catch {
      /* not absolute and no base: skip */
    }
  }
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...urls].map((u) => `  <url><loc>${esc(u)}</loc></url>`).join("\n")}\n</urlset>\n`;
  download(`${safe(mapName)}-sitemap.xml`, xml, "application/xml");
  return urls.size;
}

/** EC9.4: PNG capped at 8000 px on the long side. */
export async function exportPng(mapName: string, nodes: Node[], el: HTMLElement) {
  const bounds = getNodesBounds(nodes);
  const pad = 80;
  let w = bounds.width + pad * 2;
  let h = bounds.height + pad * 2;
  const scale = Math.min(2, 8000 / Math.max(w, h));
  const capped = scale < 2;
  w = Math.round(w);
  h = Math.round(h);
  const vp = getViewportForBounds(bounds, w, h, 0.05, 2, 0.04);
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--canvas").trim() || "#f2f2f0";
  const dataUrl = await toPng(el, {
    backgroundColor: bg,
    width: w,
    height: h,
    pixelRatio: scale,
    cacheBust: true,
    style: { width: `${w}px`, height: `${h}px`, transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` },
  });
  const blob = await (await fetch(dataUrl)).blob();
  download(`${safe(mapName)}.png`, blob, "image/png");
  return { capped };
}
