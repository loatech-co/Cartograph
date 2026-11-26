import dagre from "@dagrejs/dagre";

export const CARD_WIDTH = 220;
const CARD_CHROME = 64; // title + route rows under the thumbnail
const MAX_THUMB = 400;

export interface LayoutNode {
  id: string;
  aspect?: number | null; // height / width of the viewport capture
}
export interface LayoutEdge {
  source: string;
  target: string;
}
export type Direction = "TB" | "LR";

export function cardHeight(aspect?: number | null) {
  const a = aspect && aspect > 0 ? aspect : 0.625;
  return Math.round(Math.min(CARD_WIDTH * a, MAX_THUMB)) + CARD_CHROME;
}

/** Tree (TB) or flow (LR) layout. Returns top-left positions. */
export function autoLayout(nodes: LayoutNode[], edges: LayoutEdge[], direction: Direction = "TB") {
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: direction, nodesep: direction === "TB" ? 56 : 72, ranksep: direction === "TB" ? 120 : 160, marginx: 40, marginy: 40 });
  g.setDefaultEdgeLabel(() => ({}));
  const ids = new Set(nodes.map((n) => n.id));
  for (const n of nodes) g.setNode(n.id, { width: CARD_WIDTH, height: cardHeight(n.aspect) });
  edges.forEach((e, i) => {
    // Back arrows and loops would fold the tree; leave them out of the ranking.
    if (e.source !== e.target && ids.has(e.source) && ids.has(e.target)) g.setEdge(e.source, e.target, {}, `e${i}`);
  });
  dagre.layout(g);
  const out = new Map<string, { x: number; y: number }>();
  for (const n of nodes) {
    const p = g.node(n.id);
    out.set(n.id, { x: Math.round(p.x - p.width / 2), y: Math.round(p.y - p.height / 2) });
  }
  return out;
}

/**
 * EC5.6: place new screens without touching ones the user already positioned.
 * New nodes get the auto-layout shape, shifted to the right of the existing drawing.
 */
export function placeNewNodes(
  all: (LayoutNode & { x: number | null; y: number | null })[],
  edges: LayoutEdge[],
  direction: Direction = "TB",
) {
  const placed = all.filter((n) => n.x !== null && n.y !== null);
  const fresh = all.filter((n) => n.x === null || n.y === null);
  if (!fresh.length) return new Map<string, { x: number; y: number }>();
  const layout = autoLayout(all, edges, direction);
  if (!placed.length) return layout;
  const maxRight = Math.max(...placed.map((n) => (n.x as number) + CARD_WIDTH));
  const minTop = Math.min(...placed.map((n) => n.y as number));
  const freshPos = fresh.map((n) => layout.get(n.id)!);
  const minX = Math.min(...freshPos.map((p) => p.x));
  const minY = Math.min(...freshPos.map((p) => p.y));
  const out = new Map<string, { x: number; y: number }>();
  fresh.forEach((n, i) => out.set(n.id, { x: freshPos[i].x - minX + maxRight + 160, y: freshPos[i].y - minY + minTop }));
  return out;
}
