import type { Edge, Node } from "@xyflow/react";
import type { ConnectionKind, ScreenRow } from "@/shared/types";

export type ScreenNodeData = {
  screen: ScreenRow;
  image?: string;
  comments: number;
  dimmed?: boolean;
  highlighted?: boolean;
};
export type ScreenNode = Node<ScreenNodeData, "screen">;

export type ActionEdgeData = { label: string | null; kind: ConnectionKind };
export type ActionEdge = Edge<ActionEdgeData, "action">;

export type EditorMode = "edit" | "view" | "share";
