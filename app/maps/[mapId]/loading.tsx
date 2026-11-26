/** Canvas placeholder while a map loads (audit G23). */
export default function Loading() {
  return (
    <div className="relative h-dvh w-full bg-canvas [background-image:radial-gradient(var(--canvas-dot)_1.2px,transparent_1.2px)] [background-size:22px_22px]" aria-busy="true" aria-label="Loading map">
      <div className="absolute top-3 left-3 h-[46px] w-56 cg-skeleton rounded-xl" />
      <div className="absolute top-3 left-1/2 h-[46px] w-80 -translate-x-1/2 cg-skeleton rounded-xl" />
      <div className="absolute inset-0 flex items-center justify-center gap-6">
        {[0, 1, 2].map((i) => (
          <div key={i} className="cg-skeleton h-72 w-[220px] rounded-[12px]" />
        ))}
      </div>
    </div>
  );
}
