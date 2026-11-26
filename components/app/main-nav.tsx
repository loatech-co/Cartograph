"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";

const items = [
  { href: "/projects", label: "Projects", match: (p: string) => p.startsWith("/projects") },
  { href: "/docs/mcp", label: "Connect an agent", match: (p: string) => p.startsWith("/docs/mcp") },
];

export function MainNav() {
  const path = usePathname();
  return (
    <nav className="ml-4 hidden items-center gap-1 text-sm sm:flex" aria-label="Main">
      {items.map((i) => {
        const active = i.match(path);
        return (
          <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined} className={clsx("rounded-lg px-2.5 py-1.5", active ? "bg-surface-2 font-medium text-text" : "text-muted hover:bg-surface-2 hover:text-text")}>
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
