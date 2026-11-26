import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { UserMenu } from "@/components/app/user-menu";
import { displayName, requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireUser();
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link href="/projects" aria-label="Your projects">
            <Logo />
          </Link>
          <nav className="ml-4 hidden items-center gap-1 text-sm sm:flex" aria-label="Main">
            <Link href="/projects" className="rounded-lg px-2.5 py-1.5 text-muted hover:bg-surface-2 hover:text-text">Projects</Link>
            <Link href="/docs/mcp" className="rounded-lg px-2.5 py-1.5 text-muted hover:bg-surface-2 hover:text-text">Connect an agent</Link>
          </nav>
          <div className="ml-auto">
            <UserMenu name={displayName(profile)} email={profile.email} />
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}
