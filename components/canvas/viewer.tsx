"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Minus, Plus, X } from "lucide-react";
import { clsx } from "clsx";
import type { ScreenRow } from "@/shared/types";

/** Full-size capture viewer. ← → walk the screens, Esc closes (F6). Tall pages scroll (EC6.2). */
export function Viewer({
  screens,
  index,
  which,
  urlFor,
  onIndex,
  onWhich,
  onClose,
}: {
  screens: ScreenRow[];
  index: number;
  which: "viewport" | "full";
  urlFor: (s: ScreenRow, which: "viewport" | "full") => string | undefined;
  onIndex: (i: number) => void;
  onWhich: (w: "viewport" | "full") => void;
  onClose: () => void;
}) {
  const s = screens[index];
  const viewKey = `${index}:${which}`;
  const [zoomState, setZoomState] = useState({ key: viewKey, value: 1 });
  const zoom = zoomState.key === viewKey ? zoomState.value : 1;
  const setZoom = (fn: (z: number) => number) => setZoomState({ key: viewKey, value: fn(zoom) });
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const src = s ? urlFor(s, which) ?? urlFor(s, "viewport") : undefined;
  const hasFull = s ? !!urlFor(s, "full") : false;

  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [index, which]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        // Keep focus inside the viewer (audit G25).
        const root = closeRef.current?.closest("[role=dialog]");
        const items = root ? [...root.querySelectorAll<HTMLElement>("button:not([disabled])")] : [];
        if (items.length) {
          const i = items.indexOf(document.activeElement as HTMLElement);
          const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i === items.length - 1 ? 0 : i + 1;
          e.preventDefault();
          items[next].focus();
        }
      } else if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" && index < screens.length - 1) onIndex(index + 1);
      else if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      else if (e.key === "f" && hasFull) onWhich(which === "full" ? "viewport" : "full");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, screens.length, onIndex, onClose, onWhich, which, hasFull]);

  if (!s) return null;
  const width = s.capture?.width ?? 1440;

  return (
    <div role="dialog" aria-modal="true" aria-label={`${s.title} capture`} className="fixed inset-0 z-50 flex flex-col bg-[#0b0b0c]/95 text-white backdrop-blur-sm">
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{s.title}</p>
          <p className="truncate font-mono text-xs text-white/55">{s.route ?? s.url}{s.state ? ` · ${s.state}` : ""}</p>
        </div>
        <div className="flex items-center rounded-lg bg-white/10 p-0.5 text-xs">
          {(["viewport", "full"] as const).map((w) => (
            <button key={w} disabled={w === "full" && !hasFull} onClick={() => onWhich(w)} className={clsx("rounded-md px-2.5 py-1 disabled:opacity-40", which === w ? "bg-white text-black" : "text-white/70 hover:text-white")}>
              {w === "viewport" ? "Screen" : "Full page"}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-0.5">
          <button onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))} className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Zoom out"><Minus size={15} /></button>
          <span className="w-11 text-center text-xs tabular-nums text-white/70">{Math.round(zoom * 100)}%</span>
          <button onClick={() => setZoom((z) => Math.min(3, z + 0.25))} className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Zoom in"><Plus size={15} /></button>
        </div>
        <span className="hidden text-xs text-white/50 tabular-nums sm:inline">{index + 1} / {screens.length}</span>
        <button ref={closeRef} onClick={onClose} className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close viewer"><X size={18} /></button>
      </div>
      <div className="relative flex min-h-0 flex-1">
        <button disabled={index === 0} onClick={() => onIndex(index - 1)} className="absolute top-1/2 left-3 z-10 -translate-y-1/2 rounded-full bg-white/10 p-2.5 hover:bg-white/20 disabled:opacity-0" aria-label="Previous screen"><ChevronLeft size={18} /></button>
        <div ref={ref} className="flex-1 overflow-auto px-16 py-8">
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={`${which === "full" ? "Full page" : "Screen"} capture of ${s.title}`}
              decoding="async"
              className="mx-auto rounded-lg shadow-2xl"
              style={{ width: Math.min(width, 1200) * zoom, maxWidth: zoom <= 1 ? "100%" : "none" }}
            />
          ) : (
            <p className="mt-20 text-center text-sm text-white/60">No capture for this screen.</p>
          )}
          {s.does ? <p className="mx-auto mt-6 max-w-xl text-center text-sm leading-relaxed text-white/75">{s.does}</p> : null}
        </div>
        <button disabled={index === screens.length - 1} onClick={() => onIndex(index + 1)} className="absolute top-1/2 right-3 z-10 -translate-y-1/2 rounded-full bg-white/10 p-2.5 hover:bg-white/20 disabled:opacity-0" aria-label="Next screen"><ChevronRight size={18} /></button>
      </div>
    </div>
  );
}
