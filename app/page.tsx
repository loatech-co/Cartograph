import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Code2, MousePointerClick, Workflow } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) redirect("/projects");

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-4 sm:px-6">
        <Logo />
        <div className="ml-auto flex items-center gap-2">
          <Link href="/login" className="rounded-lg px-3 py-2 text-sm text-muted hover:text-text">Sign in</Link>
          <Link href="/signup" className="rounded-[10px] bg-text px-3.5 py-2 text-sm font-medium text-bg hover:opacity-90">Get started</Link>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 sm:px-6">
        <section className="pt-[10vh] pb-16">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs text-muted">
            <span className="size-1.5 rounded-full bg-accent" /> Maps from code, not guesses
          </p>
          <h1 className="max-w-3xl text-[clamp(36px,6vw,64px)] leading-[1.02] font-semibold tracking-[-0.045em]">
            See every screen of your product, connected.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
            Your agent reads the repo, captures each screen in the right state and draws the map. Drag screens around, follow the arrows, click any screen to see what the user does there.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="inline-flex h-11 items-center gap-2 rounded-xl bg-text px-5 text-[15px] font-medium text-bg hover:opacity-90">
              Map your product <ArrowRight size={16} />
            </Link>
            <Link href="/login" className="inline-flex h-11 items-center rounded-xl border border-border px-5 text-[15px] font-medium hover:bg-surface-2">Sign in</Link>
          </div>
        </section>
        <section className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-3">
          {[
            { icon: Code2, title: "From the repo", body: "The local MCP reads routes and states with your agent's own access. No GitHub permissions." },
            { icon: Workflow, title: "Real captures", body: "Playwright opens each screen in the state you describe and takes viewport and full-page shots." },
            { icon: MousePointerClick, title: "A living canvas", body: "Arrows stay attached as you move screens. Comments, versions and share links included." },
          ].map((f) => (
            <div key={f.title} className="bg-surface p-6">
              <f.icon size={18} className="text-accent" />
              <h2 className="mt-4 text-[15px] font-semibold tracking-[-0.01em]">{f.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.body}</p>
            </div>
          ))}
        </section>
      </main>
      <footer className="mx-auto w-full max-w-6xl px-4 py-10 text-xs text-subtle sm:px-6">Cartograph</footer>
    </div>
  );
}
