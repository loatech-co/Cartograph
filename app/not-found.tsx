import Link from "next/link";
import { Logo } from "@/components/brand/logo";

/** App-wide not found: also what members see for projects or maps they can't open (audit G5). */
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="px-6 py-5">
        <Link href="/projects" aria-label="Cartograph home"><Logo /></Link>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-6 pb-24 text-center">
        <p className="font-mono text-xs text-subtle">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.03em]">We can&apos;t find that page</h1>
        <p className="mt-2 max-w-sm text-sm text-muted">
          It may have been deleted, or you may not have access to it. If someone shared it with you, ask them to add you to the project.
        </p>
        <Link href="/projects" className="mt-6 inline-flex h-10 items-center rounded-xl bg-text px-4 text-sm font-medium text-bg hover:opacity-90">Go to your projects</Link>
      </main>
    </div>
  );
}
