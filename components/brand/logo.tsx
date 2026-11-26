/** Temporary Cartograph mark: two screens joined by a route, inside a rounded tile. */
export function LogoMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <rect width="32" height="32" rx="9" fill="var(--text)" />
      <rect x="6.5" y="7" width="8" height="10" rx="2" fill="var(--bg)" />
      <rect x="17.5" y="15" width="8" height="10" rx="2" fill="var(--bg)" />
      <path d="M14.5 12h3.5a3 3 0 0 1 3 3" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="21" cy="15" r="1.6" fill="var(--accent)" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className ?? ""}`}>
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-[-0.02em] text-text">Cartograph</span>
    </span>
  );
}
