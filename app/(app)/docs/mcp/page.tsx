import type { Metadata } from "next";
import Link from "next/link";
import { CopyField } from "@/components/ui/copy-field";
import { env } from "@/lib/env";
import { ERRORS } from "@/shared/errors";

export const metadata: Metadata = { title: "Connect an agent" };

export default function McpDocs() {
  const cliPath = "<path-to>/Cartograph/cli/dist/cartograph.mjs";
  const local = JSON.stringify(
    { mcpServers: { cartograph: { command: "node", args: [cliPath, "mcp"], env: { CARTOGRAPH_URL: env.siteUrl, CARTOGRAPH_TOKEN: "cgt_…" } } } },
    null,
    2,
  );
  const remote = JSON.stringify({ mcpServers: { "cartograph-remote": { type: "http", url: `${env.siteUrl}/api/mcp`, headers: { Authorization: "Bearer cgt_…" } } } }, null, 2);

  return (
    <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-[-0.03em]">Connect an agent</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">
        Cartograph has two MCP servers. The <strong className="text-text">local</strong> one runs next to your agent: it reads the repo with the agent&apos;s own access, opens each screen with Playwright and uploads the captures. The <strong className="text-text">remote</strong> one edits maps from anywhere but can&apos;t take screenshots.
      </p>

      <h2 className="mt-10 text-lg font-semibold tracking-[-0.02em]">1. Create a token</h2>
      <p className="mt-2 text-sm text-muted">In <Link href="/settings/tokens" className="text-text underline underline-offset-2">Settings → API tokens</Link>. Keep it in your agent&apos;s config or an environment variable, never in the repo.</p>

      <h2 className="mt-10 text-lg font-semibold tracking-[-0.02em]">2. Add the local MCP (recommended)</h2>
      <p className="mt-2 mb-3 text-sm text-muted">Add this to <code className="font-mono text-xs">.mcp.json</code> in your repo, or run <code className="font-mono text-xs">claude mcp add</code>. Then run <code className="font-mono text-xs">npx playwright install chromium</code> once.</p>
      <CopyField value={local} label="Local MCP config" multiline />

      <h2 className="mt-10 text-lg font-semibold tracking-[-0.02em]">3. Ask your agent</h2>
      <ul className="mt-3 space-y-2 text-sm">
        <li className="rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs">Map this app into Cartograph project “AutoPouncer”. Include every route and its main states.</li>
        <li className="rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs">Recapture the onboarding screens and sync them.</li>
      </ul>
      <p className="mt-3 text-sm text-muted">
        The agent calls <code className="font-mono text-xs">inspect_repo</code>, writes <code className="font-mono text-xs">cartograph.json</code> with <code className="font-mono text-xs">write_spec</code>, then <code className="font-mono text-xs">capture</code> and <code className="font-mono text-xs">sync</code>. No app running? <code className="font-mono text-xs">crawl</code> maps a URL instead.
      </p>

      <h2 className="mt-10 text-lg font-semibold tracking-[-0.02em]">Remote MCP</h2>
      <p className="mt-2 mb-3 text-sm text-muted">For agents that aren&apos;t on your machine. Same token.</p>
      <CopyField value={remote} label="Remote MCP config" multiline />

      <h2 className="mt-10 text-lg font-semibold tracking-[-0.02em]">Errors</h2>
      <p className="mt-2 text-sm text-muted">Every tool returns a code, a message and a hint with the next step.</p>
      <div className="mt-4 overflow-hidden rounded-xl border border-border">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-surface-2 text-muted">
            <tr><th className="px-3 py-2 font-medium">Code</th><th className="px-3 py-2 font-medium">What to do</th></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {Object.entries(ERRORS).map(([code, e]) => (
              <tr key={code}><td className="px-3 py-2 font-mono text-xs whitespace-nowrap">{code}</td><td className="px-3 py-2 text-muted">{e.hint}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
