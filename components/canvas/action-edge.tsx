"use client";
import { memo } from "react";
import { BaseEdge, EdgeLabelRenderer, getBezierPath, useInternalNode, type EdgeProps } from "@xyflow/react";
import { clsx } from "clsx";
import { edgeParams, loopPath } from "./geometry";
import type { ActionEdge as ActionEdgeT } from "./types";
import { useEditorCtx } from "./editor-context";

const dash: Record<string, string | undefined> = { back: "6 5", modal: "2 4", redirect: "10 4 2 4" };

function ActionEdgeImpl({ id, source, target, data, selected, markerEnd }: EdgeProps<ActionEdgeT>) {
  const s = useInternalNode(source);
  const t = useInternalNode(target);
  const { openEdge } = useEditorCtx();
  if (!s || !t) return null;

  let path: string;
  let lx: number;
  let ly: number;
  if (source === target) {
    ({ path, labelX: lx, labelY: ly } = loopPath(s));
  } else {
    const p = edgeParams(s, t);
    [path, lx, ly] = getBezierPath({ sourceX: p.sx, sourceY: p.sy, sourcePosition: p.sourcePos, targetX: p.tx, targetY: p.ty, targetPosition: p.targetPos, curvature: 0.3 });
  }
  const kind = data?.kind ?? "navigate";

  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={18} style={{ strokeDasharray: dash[kind], stroke: selected ? "var(--accent)" : undefined, strokeWidth: selected ? 2 : 1.5 }} />
      {data?.label ? (
        <EdgeLabelRenderer>
          <button
            type="button"
            onClick={() => openEdge(id)}
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
            className={clsx(
              "nodrag nopan pointer-events-auto absolute max-w-[180px] truncate rounded-full border px-2 py-0.5 text-[11px] font-medium shadow-sm transition-colors",
              selected ? "border-accent bg-accent text-on-accent" : "border-border bg-surface text-muted hover:border-border-strong hover:text-text",
            )}
          >
            {data.label}
          </button>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

export const ActionEdge = memo(ActionEdgeImpl);
