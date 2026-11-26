"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, KeyRound } from "lucide-react";
import { clsx } from "clsx";
import { Button, Notice } from "@/components/ui/primitives";
import { CopyField } from "@/components/ui/copy-field";
import { submitWith } from "@/components/ui/submit";
import { createApiToken, type ActionResult } from "../../actions";
import { timeAgo } from "@/lib/format";

type Props = {
  siteUrl: string;
  hasToken: boolean;
  agentConnected: boolean;
  lastSync: { status: string; mapId: string; finishedAt: string | null } | null;
  projectName: string;
  errors: { code: string; hint: string }[];
};

export function AgentSetup({ siteUrl, hasToken, agentConnected, lastSync, projectName, errors }: Props) {
  const router = useRouter();
  const [state, action, pending] = useActionState<ActionResult<{ token: string }> | undefined, FormData>(createApiToken, undefined);
  const token = state?.ok ? state.data?.token ?? null : null;
  const [client, setClient] = useState<"claude" | "json">("claude");
  useEffect(() => {
    if (token) router.refresh();
  }, [token, router]);

  const tokenValue = token ?? "PASTE_YOUR_TOKEN";
  const pkg = `${siteUrl}/cli/cartograph-cli.tgz`;
  const claudeCmd = `claude mcp add cartograph --env CARTOGRAPH_URL=${siteUrl} --env CARTOGRAPH_TOKEN=${tokenValue} -- npx -y ${pkg} mcp`;
  const json = JSON.stringify({ mcpServers: { cartograph: { command: "npx", args: ["-y", pkg, "mcp"], env: { CARTOGRAPH_URL: siteUrl, CARTOGRAPH_TOKEN: tokenValue } } } }, null, 2);
  const remote = JSON.stringify({ mcpServers: { "cartograph-remote": { type: "http", url: `${siteUrl}/api/mcp`, headers: { Authorization: `Bearer ${tokenValue}` } } } }, null, 2);
  const tokenDone = hasToken || !!token;

  return (
    <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-[-0.03em]">Connect an agent</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">
        Your agent reads your repo, opens every screen in the right state and draws the map here. It takes three steps, and nothing needs GitHub access.
      </p>

      <ol className="mt-8 space-y-4">
        <Step n={1} done={tokenDone} title="Create a token for your agent">
          {token ? (
            <div className="space-y-3">
              <Notice tone="warning">This is the only time you&apos;ll see it. It&apos;s already filled into step 2.</Notice>
              <CopyField value={token} label="API token" />
            </div>
          ) : (
            <form onSubmit={submitWith(action)} className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="name" value="Agent setup" />
              <input type="hidden" name="expires" value="90" />
              <Button type="submit" variant="accent" loading={pending}>
                <KeyRound size={14} /> {hasToken ? "Create another token" : "Create token"}
              </Button>
              <span className="text-[13px] text-muted">
                {hasToken ? "You already have one. Create a new one if you didn't keep it." : "Expires in 90 days."}{" "}
                <Link href="/settings/tokens" className="underline underline-offset-2 hover:text-text">Manage tokens</Link>
              </span>
              {state && !state.ok ? <p role="alert" className="w-full text-[13px] text-danger">{state.error}</p> : null}
            </form>
          )}
        </Step>

        <Step n={2} done={agentConnected} title="Add Cartograph to your agent" hint={agentConnected ? "Your agent has connected." : "Run this once in a terminal. It needs Node 20 or later."}>
          <div className="mb-3 flex gap-1 rounded-lg bg-surface-2 p-0.5 text-xs" role="radiogroup" aria-label="Agent">
            {([["claude", "Claude Code"], ["json", "Other agents (.mcp.json)"]] as const).map(([v, label]) => (
              <button key={v} role="radio" aria-checked={client === v} onClick={() => setClient(v)} className={clsx("rounded-md px-2.5 py-1", client === v ? "bg-surface font-medium shadow-sm" : "text-muted hover:text-text")}>
                {label}
              </button>
            ))}
          </div>
          <CopyField value={client === "claude" ? claudeCmd : json} label={client === "claude" ? "Command" : "MCP config"} multiline />
          {!tokenDone || !token ? <p className="mt-2 text-[13px] text-muted">Replace PASTE_YOUR_TOKEN with your token{token ? "" : ", or create one in step 1 to fill it in"}.</p> : null}
          <p className="mt-2 text-[13px] text-muted">The first capture asks to install a browser once: <code className="font-mono text-xs">npx playwright install chromium</code>.</p>
        </Step>

        <Step
          n={3}
          done={!!lastSync}
          title="Ask your agent to map the app"
          hint={lastSync ? <>Last sync {lastSync.finishedAt ? timeAgo(lastSync.finishedAt) : "is running"} ({lastSync.status}). <Link className="underline underline-offset-2" href={`/maps/${lastSync.mapId}`}>Open the map</Link></> : "Start your app's dev server first, then ask from the repo folder:"}
        >
          <div className="space-y-2">
            <CopyField value={`Map this app into Cartograph project "${projectName}". Include every route and its main states.`} label="Prompt to map the app" />
            <CopyField value="Recapture the screens that changed and sync them to Cartograph." label="Prompt to update the map" />
          </div>
          <p className="mt-2 text-[13px] text-muted">No repo at hand? Ask it to crawl a URL instead.</p>
        </Step>
      </ol>

      <details className="mt-10 rounded-xl border border-border p-4">
        <summary className="cursor-pointer text-sm font-medium">Use it from anywhere (remote MCP)</summary>
        <p className="mt-2 mb-3 text-[13px] text-muted">For agents that aren&apos;t on your computer. They can read and edit maps but can&apos;t take screenshots.</p>
        <CopyField value={remote} label="Remote MCP config" multiline />
      </details>

      <details className="mt-3 rounded-xl border border-border p-4">
        <summary className="cursor-pointer text-sm font-medium">If something goes wrong</summary>
        <p className="mt-2 text-[13px] text-muted">Every error has a code and a next step. Your agent sees the same hint.</p>
        <div className="mt-3 overflow-hidden rounded-lg border border-border">
          <table className="w-full text-left text-[13px]">
            <tbody className="divide-y divide-border">
              {errors.map((e) => (
                <tr key={e.code}><td className="px-3 py-2 font-mono text-xs whitespace-nowrap">{e.code}</td><td className="px-3 py-2 text-muted">{e.hint}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </article>
  );
}

function Step({ n, done, title, hint, children }: { n: number; done: boolean; title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="rounded-2xl border border-border bg-surface p-5">
      <div className="flex items-start gap-3">
        <span aria-hidden className={clsx("flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold", done ? "bg-success text-white" : "bg-surface-2 text-text")}>
          {done ? <Check size={14} /> : n}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">
            {title} <span className="sr-only">{done ? "(done)" : "(to do)"}</span>
          </h2>
          {hint ? <p className="mt-0.5 text-[13px] text-muted">{hint}</p> : null}
          <div className="mt-3">{children}</div>
        </div>
      </div>
    </li>
  );
}
