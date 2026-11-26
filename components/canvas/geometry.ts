import { Position, type InternalNode } from "@xyflow/react";

/**
 * Floating edges: arrows attach to the nearest side of each card, so they re-route as cards move
 * and never detach (F5). Based on the line between card centers.
 */
function center(n: InternalNode) {
  const { x, y } = n.internals.positionAbsolute;
  const w = n.measured.width ?? 0;
  const h = n.measured.height ?? 0;
  return { x: x + w / 2, y: y + h / 2, w, h };
}

function intersection(from: InternalNode, to: InternalNode) {
  const a = center(from);
  const b = center(to);
  const w = a.w / 2;
  const h = a.h / 2;
  const xx1 = (b.x - a.x) / (2 * w) - (b.y - a.y) / (2 * h);
  const yy1 = (b.x - a.x) / (2 * w) + (b.y - a.y) / (2 * h);
  const k = 1 / (Math.abs(xx1) + Math.abs(yy1) || 1);
  const xx3 = k * xx1;
  const yy3 = k * yy1;
  return { x: w * (xx3 + yy3) + a.x, y: h * (-xx3 + yy3) + a.y };
}

function side(n: InternalNode, p: { x: number; y: number }): Position {
  const { x, y } = n.internals.positionAbsolute;
  const w = n.measured.width ?? 0;
  const h = n.measured.height ?? 0;
  const px = Math.round(p.x);
  const py = Math.round(p.y);
  if (px <= Math.round(x) + 1) return Position.Left;
  if (px >= Math.round(x + w) - 1) return Position.Right;
  if (py <= Math.round(y) + 1) return Position.Top;
  if (py >= Math.round(y + h) - 1) return Position.Bottom;
  return Position.Top;
}

export function edgeParams(source: InternalNode, target: InternalNode) {
  const s = intersection(source, target);
  const t = intersection(target, source);
  return { sx: s.x, sy: s.y, tx: t.x, ty: t.y, sourcePos: side(source, s), targetPos: side(target, t) };
}

/** Self-loop path on the right side of a card (EC5.3). */
export function loopPath(n: InternalNode) {
  const { x, y } = n.internals.positionAbsolute;
  const w = n.measured.width ?? 0;
  const sx = x + w;
  const sy = y + 40;
  const ey = y + 90;
  const path = `M ${sx} ${sy} C ${sx + 70} ${sy - 10}, ${sx + 70} ${ey + 10}, ${sx + 2} ${ey}`;
  return { path, labelX: sx + 54, labelY: (sy + ey) / 2 };
}
