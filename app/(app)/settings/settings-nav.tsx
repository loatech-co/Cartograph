"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";

export function SettingsNav() {
  const path = usePathname();
  const tabs = [
    { href: "/settings", label: "Profile and security" },
    { href: "/settings/tokens", label: "API tokens" },
  ];
  return (
    <div className="mt-6 mb-8 flex gap-1 border-b border-border">
      {tabs.map((t) => {
        const active = path === t.href;
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined} className={clsx("-mb-px border-b-2 px-3 pb-2.5 text-sm", active ? "border-text font-medium" : "border-transparent text-muted hover:text-text")}>
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
