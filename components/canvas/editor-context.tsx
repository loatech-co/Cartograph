"use client";
import { createContext, useContext } from "react";
import type { EditorMode } from "./types";

export type EditorCtx = {
  mode: EditorMode;
  refreshImage: (screenId: string) => Promise<boolean>;
  openEdge: (edgeId: string) => void;
};

export const EditorContext = createContext<EditorCtx>({ mode: "view", refreshImage: async () => false, openEdge: () => {} });
export const useEditorCtx = () => useContext(EditorContext);
