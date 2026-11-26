"use client";
import { memo, useState } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { AlertTriangle, CircleDashed, ImageOff, MessageSquare, RefreshCw, XCircle } from "lucide-react";
import { clsx } from "clsx";
import { CARD_WIDTH, cardHeight } from "@/lib/layout";
import { sectionColor } from "./sections";
import type { ScreenNode as ScreenNodeT } from "./types";
import { useEditorCtx } from "./editor-context";

const sides = [Position.Top, Position.Right, Position.Bottom, Position.Left];

function ScreenNodeImpl({ data, selected }: NodeProps<ScreenNodeT>) {
  const { screen, image, comments, dimmed, highlighted } = data;
  const { mode, refreshImage } = useEditorCtx();
  const [broken, setBroken] = useState(false);
  const aspect = screen.capture?.width && screen.capture?.height ? screen.capture.height / screen.capture.width : null;
  const thumbH = cardHeight(aspect) - 64;
  const color = sectionColor(screen.section);

  return (
    <div
      style={{ width: CARD_WIDTH }}
      className={clsx(
        "group/node relative rounded-[12px] border bg-surface shadow-sm transition-[box-shadow,border-color,opacity] duration-150",
        selected ? "border-accent shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_22%,transparent)]" : highlighted ? "border-accent/60" : "border-border hover:border-border-strong hover:shadow-md",
        dimmed && "opacity-25",
        screen.status === "stale" && "opacity-60",
      )}
      aria-label={`${screen.title}${screen.route ? `, ${screen.route}` : ""}`}
    >
      {sides.map((p) => (
        <Handle key={p} id={p} type="source" position={p} isConnectable={mode === "edit"} className={mode === "edit" ? "" : "!hidden"} />
      ))}
      <div className="relative overflow-hidden rounded-t-[11px] bg-surface-2" style={{ height: thumbH }}>
        {image && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={image}
            alt=""
            draggable={false}
            loading="lazy"
            decoding="async"
            onError={() => {
              // EC5.2: signed URL may have expired; ask for a fresh one once.
              if (!broken) {
                setBroken(true);
                refreshImage(screen.id).then((ok) => ok && setBroken(false));
              }
            }}
            className="h-full w-full object-cover object-top"
          />
        ) : (
          <Placeholder status={screen.status} errorCode={screen.error_code} broken={broken} route={screen.route ?? screen.url} />
        )}
        {comments > 0 ? (
          <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-text/85 px-1.5 py-0.5 text-[10px] font-medium text-bg backdrop-blur">
            <MessageSquare size={10} /> {comments}
          </span>
        ) : null}
        {screen.status === "warning" || screen.status === "stale" ? (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-warning-soft px-1.5 py-0.5 text-[10px] font-medium text-warning">
            <AlertTriangle size={10} /> {screen.status === "stale" ? "Not in last sync" : screen.capture?.redirected ? "Redirected" : "Warning"}
          </span>
        ) : null}
      </div>
      <div className="flex h-16 flex-col justify-center gap-0.5 border-t border-border px-3">
        <div className="flex items-center gap-1.5">
          {color ? <span className="size-2 shrink-0 rounded-full" style={{ background: color.fg }} title={screen.section ?? undefined} /> : null}
          <p className="truncate text-[13px] font-semibold tracking-[-0.01em] text-text" title={screen.title}>{screen.title}</p>
        </div>
        <p className="truncate font-mono text-[11px] text-muted">{screen.state ? `${screen.route ?? ""}${screen.route ? " · " : ""}${screen.state}` : screen.route ?? screen.url ?? "No route"}</p>
      </div>
    </div>
  );
}

function Placeholder({ status, errorCode, broken, route }: { status: string; errorCode: string | null; broken: boolean; route: string | null }) {
  const { icon: Icon, text } =
    status === "failed"
      ? { icon: XCircle, text: errorCode ? errorCode.replaceAll("_", " ").toLowerCase() : "capture failed" }
      : broken
        ? { icon: RefreshCw, text: "Reloading image" }
        : status === "manual"
          ? { icon: ImageOff, text: "No capture" }
          : { icon: CircleDashed, text: "Waiting for capture" };
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center [background-image:repeating-linear-gradient(135deg,transparent_0_8px,var(--border)_8px_9px)]">
      <span className="flex items-center gap-1.5 rounded-full bg-surface px-2 py-1 text-[11px] font-medium text-muted shadow-sm">
        <Icon size={12} className={status === "failed" ? "text-danger" : ""} /> {text}
      </span>
      {route ? <span className="max-w-full truncate font-mono text-[10px] text-subtle">{route}</span> : null}
    </div>
  );
}

export const ScreenNode = memo(ScreenNodeImpl);
