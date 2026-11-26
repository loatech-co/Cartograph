"use client";
import { submitWith } from "@/components/ui/submit";
import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Plus } from "lucide-react";
import { Badge, Button, Card, Field, Input, Notice, Select } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { CopyField } from "@/components/ui/copy-field";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm";
import { timeAgo } from "@/lib/format";
import { createApiToken, revokeApiToken, type ActionResult } from "../../actions";

type T = { id: string; name: string; prefix: string; last_used_at: string | null; expires_at: string | null; revoked_at: string | null; created_at: string };

export function TokensView({ tokens }: { tokens: T[] }) {
  const router = useRouter();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [state, action, pending] = useActionState<ActionResult<{ token: string }> | undefined, FormData>(createApiToken, undefined);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [confirmUi, confirm] = useConfirm();
  const created = state?.ok ? state.data?.token ?? null : null;
  const shown = created && created !== dismissed ? created : null;
  const setShown = (v: null) => setDismissed(v ?? created);

  useEffect(() => {
    if (created) router.refresh();
  }, [created, router]);

  const status = (t: T) => (t.revoked_at ? "Revoked" : t.expires_at && new Date(t.expires_at) < new Date() ? "Expired" : null);
  const active = tokens.filter((t) => !status(t));
  const inactive = tokens.filter((t) => status(t));

  return (
    <div className="max-w-2xl">
      <div className="mb-5 flex items-start justify-between gap-4">
        <p className="text-sm text-muted">Tokens let your agent and the Cartograph CLI read and write your maps. They act as you, in every project you can edit.</p>
        <Button variant="primary" onClick={() => { setShown(null); setCreating(true); }}><Plus size={15} /> New token</Button>
      </div>
      {active.length === 0 && inactive.length === 0 ? (
        <Card className="flex flex-col items-center px-6 py-12 text-center">
          <KeyRound size={20} className="text-subtle" />
          <p className="mt-3 text-sm font-medium">No tokens yet</p>
          <p className="mt-1 max-w-xs text-[13px] text-muted">Create one to connect Claude Code or another agent, or follow <Link href="/docs/mcp" className="text-text underline underline-offset-2">Connect an agent</Link>.</p>
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {[...active, ...inactive].map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate text-sm font-medium">
                    {t.name} {status(t) ? <Badge tone="danger">{status(t)}</Badge> : null}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-muted">
                    {t.prefix}… · created {timeAgo(t.created_at)} · {t.last_used_at ? `used ${timeAgo(t.last_used_at)}` : "never used"}
                    {t.expires_at && !status(t) ? ` · expires ${new Date(t.expires_at).toLocaleDateString("en-US")}` : ""}
                  </p>
                </div>
                {!status(t) ? (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={async () => { if (!(await confirm({ title: `Revoke “${t.name}”?`, body: "Agents using it stop working right away. This can't be undone.", confirm: "Revoke token", danger: true }))) return; start(async () => { const r = await revokeApiToken(t.id); toast({ message: r.ok ? r.message ?? "Revoked." : r.error, tone: r.ok ? "success" : "danger" }); router.refresh(); }); }}>
                    Revoke
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {confirmUi}
      <Dialog open={creating} onClose={() => { setCreating(false); setShown(null); }} title={shown ? "Copy your token" : "New API token"} description={shown ? undefined : "Name it after where it'll live, so you know what to revoke later."}>
        {shown ? (
          <div className="flex flex-col gap-4">
            <Notice tone="warning">This is the only time you&apos;ll see it. If you lose it, revoke it and create another.</Notice>
            <CopyField value={shown} label="API token" />
            <p className="text-[13px] text-muted">Next: <Link href="/docs/mcp" className="text-text underline underline-offset-2">connect your agent</Link>.</p>
            <div className="flex justify-end"><Button variant="primary" onClick={() => { setCreating(false); setShown(null); }}>Done</Button></div>
          </div>
        ) : (
          <form onSubmit={submitWith(action)} className="flex flex-col gap-4" noValidate>
            <Field label="Name" htmlFor="token-name" error={state && !state.ok ? state.error : null}>
              <Input id="token-name" name="name" placeholder="Claude Code on my laptop" maxLength={60} autoFocus />
            </Field>
            <Field label="Expires" htmlFor="expires">
              <Select id="expires" name="expires" defaultValue="90">
                <option value="30">In 30 days</option>
                <option value="90">In 90 days</option>
                <option value="365">In a year</option>
                <option value="0">Never</option>
              </Select>
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={pending}>Create token</Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
