"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyField({ value, label, multiline }: { value: string; label: string; multiline?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      {multiline ? (
        <pre aria-label={label} className="overflow-x-auto rounded-[10px] border border-border bg-surface-2 p-3 pr-12 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap text-text">{value}</pre>
      ) : (
        <input aria-label={label} readOnly value={value} onFocus={(e) => e.currentTarget.select()} className="h-10 w-full rounded-[10px] border border-border bg-surface-2 px-3 pr-12 font-mono text-xs text-text" />
      )}
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            /* clipboard blocked: the field is selectable */
          }
        }}
        className="absolute top-1.5 right-1.5 rounded-md p-1.5 text-muted hover:bg-surface hover:text-text"
        aria-label={copied ? "Copied" : `Copy ${label}`}
      >
        {copied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
      </button>
    </div>
  );
}
