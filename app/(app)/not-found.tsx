import Link from "next/link";

/** Not found inside the signed-in app: the app header is already on screen (audit G5). */
export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-28 text-center">
      <p className="font-mono text-xs text-subtle">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em]">We can&apos;t find that page</h1>
      <p className="mt-2 max-w-sm text-sm text-muted">
        It may have been deleted, or you may not have access to it. If someone shared it with you, ask them to add you to the project.
      </p>
      <Link href="/projects" className="mt-6 inline-flex h-10 items-center rounded-xl bg-text px-4 text-sm font-medium text-bg hover:opacity-90">Go to your projects</Link>
    </div>
  );
}
