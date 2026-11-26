"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";

export function ProjectTabs({ projectId, isOwner }: { projectId: string; isOwner: boolean }) {
  const path = usePathname();
  const base = `/projects/${projectId}`;
  const tabs = [
    { href: base, label: "Maps" },
    { href: `${base}/members`, label: "Members" },
    ...(isOwner ? [{ href: `${base}/settings`, label: "Settings" }] : []),
  ];
  return (
    <div className="mt-6 mb-8 flex gap-1 border-b border-border" role="tablist" aria-label="Project sections">
      {tabs.map((t) => {
        const active = t.href === base ? path === base : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            role="tab"
            aria-selected={active}
            className={clsx("-mb-px border-b-2 px-3 pb-2.5 text-sm transition-colors", active ? "border-text font-medium text-text" : "border-transparent text-muted hover:text-text")}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
