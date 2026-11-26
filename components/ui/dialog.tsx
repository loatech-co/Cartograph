"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { clsx } from "clsx";

/** Native <dialog>: focus trap, Esc and backdrop for free. */
export function Dialog({ open, onClose, title, description, children, footer, size = "md" }: { open: boolean; onClose: () => void; title: string; description?: ReactNode; children?: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby="dialog-title"
      className={clsx(
        "m-auto w-[calc(100%-32px)] rounded-2xl border border-border bg-surface p-0 text-text shadow-lg backdrop:bg-black/40 backdrop:backdrop-blur-[2px] open:cg-enter",
        size === "sm" ? "max-w-sm" : size === "lg" ? "max-w-2xl" : "max-w-md",
      )}
    >
      {open ? (
        <div className="flex flex-col">
          <div className="flex items-start gap-3 px-5 pt-5">
            <div className="flex-1">
              <h2 id="dialog-title" className="text-base font-semibold tracking-[-0.01em]">
                {title}
              </h2>
              {description ? <div className="mt-1 text-sm text-muted">{description}</div> : null}
            </div>
            <button onClick={onClose} className="-mr-1.5 -mt-1 rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text" aria-label="Close">
              <X size={16} />
            </button>
          </div>
          {children ? <div className="px-5 pt-4">{children}</div> : null}
          {footer ? <div className="flex justify-end gap-2 px-5 pt-5 pb-5">{footer}</div> : <div className="h-5" />}
        </div>
      ) : null}
    </dialog>
  );
}
