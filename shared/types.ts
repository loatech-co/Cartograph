import { z } from "zod";
import { connectionKind } from "./spec";

export type Role = "owner" | "editor" | "viewer";
export type ConnectionKind = z.infer<typeof connectionKind>;
export type ScreenStatus = "pending" | "ok" | "warning" | "failed" | "manual" | "stale";
export type MapSource = "manual" | "repo" | "crawl" | "file";

/** Capture metadata stored in screens.capture. Paths are Storage object paths in the captures bucket. */
export interface CaptureInfo {
  viewport?: string;
  full?: string;
  width?: number;
  height?: number;
  fullHeight?: number;
  deviceScaleFactor?: number;
  colorScheme?: string;
  finalUrl?: string;
  redirected?: boolean;
  pageTitle?: string;
  consoleErrors?: string[];
  capturedAt?: string;
}

/** Payload the CLI and MCP send to upsert one screen. */
export const screenInputSchema = z.object({
  key: z.string().min(1).max(200),
  title: z.string().min(1).max(160),
  route: z.string().max(500).nullish(),
  url: z.string().max(2000).nullish(),
  state: z.string().max(200).nullish(),
  section: z.string().max(60).nullish(),
  does: z.string().max(4000).nullish(),
  notes: z.string().max(8000).nullish(),
  source_ref: z.string().max(500).nullish(),
  status: z.enum(["pending", "ok", "warning", "failed", "manual", "stale"]).optional(),
  error_code: z.string().max(60).nullish(),
  error_message: z.string().max(1000).nullish(),
  capture: z
    .object({
      viewport: z.string().max(500).optional(),
      full: z.string().max(500).optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      fullHeight: z.number().optional(),
      deviceScaleFactor: z.number().optional(),
      colorScheme: z.string().optional(),
      finalUrl: z.string().max(2000).optional(),
      redirected: z.boolean().optional(),
      pageTitle: z.string().max(300).optional(),
      consoleErrors: z.array(z.string().max(500)).max(20).optional(),
      capturedAt: z.string().optional(),
    })
    .nullish(),
});
export type ScreenInput = z.infer<typeof screenInputSchema>;

export const connectionInputSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string().max(120).nullish(),
  kind: connectionKind.optional(),
});
export type ConnectionInput = z.infer<typeof connectionInputSchema>;

export interface ScreenRow {
  id: string;
  map_id: string;
  project_id: string;
  key: string;
  title: string;
  route: string | null;
  url: string | null;
  state: string | null;
  section: string | null;
  does: string | null;
  notes: string | null;
  source_ref: string | null;
  status: ScreenStatus;
  error_code: string | null;
  error_message: string | null;
  x: number | null;
  y: number | null;
  capture: CaptureInfo | null;
  created_at: string;
  updated_at: string;
}

export interface ConnectionRow {
  id: string;
  map_id: string;
  source_id: string;
  target_id: string;
  label: string | null;
  kind: ConnectionKind;
}

export interface MapRow {
  id: string;
  project_id: string;
  name: string;
  description: string | null;
  source: MapSource;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  base_url: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Snapshot stored in map_versions.snapshot. */
export interface MapSnapshot {
  screens: Omit<ScreenRow, "created_at" | "updated_at" | "map_id" | "project_id">[];
  connections: { source_key: string; target_key: string; label: string | null; kind: ConnectionKind }[];
}
