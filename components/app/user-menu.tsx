"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FolderOpen, KeyRound, LogOut, Plug, Settings } from "lucide-react";
import { signOut } from "@/app/(auth)/actions";

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const initials = name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <span style={{ width: size, height: size, fontSize: size * 0.4 }} className="inline-flex shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent-text">
      {initials || "?"}
    </span>
  );
}

export function UserMenu({ name, email }: { name: string; email: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-2 rounded-full p-0.5 pr-0.5 hover:bg-surface-2" aria-label="Account menu">
        <Avatar name={name} />
      </button>
      {open ? (
        <div role="menu" className="cg-enter absolute right-0 mt-2 w-60 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-lg">
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-medium">{name}</p>
            <p className="truncate text-xs text-muted">{email}</p>
          </div>
          <div className="my-1 h-px bg-border" />
          <div className="sm:hidden">
            <Link role="menuitem" href="/projects" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-surface-2">
              <FolderOpen size={15} className="text-muted" /> Projects
            </Link>
            <Link role="menuitem" href="/docs/mcp" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-surface-2">
              <Plug size={15} className="text-muted" /> Connect an agent
            </Link>
            <div className="my-1 h-px bg-border" />
          </div>
          <Link role="menuitem" href="/settings" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-surface-2">
            <Settings size={15} className="text-muted" /> Account
          </Link>
          <Link role="menuitem" href="/settings/tokens" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-surface-2">
            <KeyRound size={15} className="text-muted" /> API tokens
          </Link>
          <div className="my-1 h-px bg-border" />
          <form action={signOut}>
            <button role="menuitem" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2">
              <LogOut size={15} className="text-muted" /> Sign out
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
