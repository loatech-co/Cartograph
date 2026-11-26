/** Shown while a project, settings or docs page loads (audit G23). */
export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6" aria-busy="true" aria-label="Loading">
      <div className="cg-skeleton h-7 w-48 rounded-lg" />
      <div className="cg-skeleton mt-3 h-4 w-80 max-w-full rounded" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="cg-skeleton h-44 rounded-[var(--radius-card)]" />
        ))}
      </div>
    </div>
  );
}
