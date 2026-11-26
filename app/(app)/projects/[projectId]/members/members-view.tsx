"use client";
import { submitWith } from "@/components/ui/submit";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { Avatar } from "@/components/app/user-menu";
import { cancelInvite, changeRole, inviteMember, removeMember, type ActionResult } from "../../../actions";

type Role = "owner" | "editor" | "viewer";
type Member = { userId: string; role: Role; email: string; name: string | null };
type Invite = { id: string; email: string; role: Role; expired: boolean };

const roleHelp: Record<Role, string> = {
  owner: "Everything, including members and deleting the project",
  editor: "Edit maps and run syncs",
  viewer: "View maps and comment",
};

export function MembersView({ projectId, meId, isOwner, archived, members, invites }: { projectId: string; meId: string; isOwner: boolean; archived: boolean; members: Member[]; invites: Invite[] }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, start] = useTransition();
  const [leaving, setLeaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<ActionResult | undefined, FormData>(inviteMember.bind(null, projectId), undefined);
  const owners = members.filter((m) => m.role === "owner").length;

  useEffect(() => {
    if (state?.ok) {
      toast({ message: state.message ?? "Done.", tone: "success" });
      formRef.current?.reset();
      router.refresh();
    }
  }, [state, toast, router]);

  const act = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await fn();
      toast({ message: r.ok ? r.message ?? "Done." : r.error, tone: r.ok ? "success" : "danger" });
      if (r.ok) router.refresh();
    });

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <div>
        <Card>
          <ul className="divide-y divide-border">
            {members.map((m) => {
              const label = m.name || m.email.split("@")[0] || "Former member";
              const lastOwner = m.role === "owner" && owners === 1;
              return (
                <li key={m.userId} className="flex items-center gap-3 px-4 py-3">
                  <Avatar name={label} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {label} {m.userId === meId ? <span className="font-normal text-muted">(you)</span> : null}
                    </p>
                    <p className="truncate text-xs text-muted">{m.email}</p>
                  </div>
                  {isOwner && m.userId !== meId ? (
                    <Select aria-label={`Role for ${label}`} className="h-8 w-28 text-[13px]" value={m.role} disabled={busy} onChange={(e) => act(() => changeRole(projectId, m.userId, e.target.value as Role))}>
                      <option value="owner">Owner</option>
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </Select>
                  ) : (
                    <Badge tone={m.role === "owner" ? "accent" : "neutral"}>{m.role[0].toUpperCase() + m.role.slice(1)}</Badge>
                  )}
                  {isOwner && m.userId !== meId ? (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => removeMember(projectId, m.userId))}>Remove</Button>
                  ) : m.userId === meId ? (
                    <Button size="sm" variant="ghost" disabled={busy || lastOwner} title={lastOwner ? "Make someone else an owner before you leave" : undefined} onClick={() => setLeaving(true)}>Leave</Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
        {invites.length ? (
          <>
            <h3 className="mt-8 mb-3 text-sm font-medium text-muted">Pending invites</h3>
            <Card>
              <ul className="divide-y divide-border">
                {invites.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{i.email}</p>
                      <p className="text-xs text-muted">{i.expired ? "Expired" : "Gets access when they sign up"} · {i.role}</p>
                    </div>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => cancelInvite(projectId, i.id))}>Cancel</Button>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        ) : null}
      </div>

      <aside>
        {isOwner && !archived ? (
          <Card className="p-5">
            <h2 className="text-sm font-semibold">Invite someone</h2>
            <p className="mt-1 text-[13px] text-muted">People without an account get access as soon as they sign up with this email.</p>
            <form ref={formRef} onSubmit={submitWith(action)} className="mt-4 flex flex-col gap-3" noValidate>
              <Input name="email" type="email" placeholder="name@company.com" aria-label="Email" required aria-invalid={state && !state.ok} />
              <Select name="role" aria-label="Role" defaultValue="editor">
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
              </Select>
              {state && !state.ok ? <p role="alert" className="text-[13px] text-danger">{state.error}</p> : null}
              <Button type="submit" variant="primary" loading={pending} className="justify-center">Send invite</Button>
            </form>
          </Card>
        ) : null}
        <dl className="mt-6 space-y-3 px-1 text-[13px]">
          {(Object.keys(roleHelp) as Role[]).map((r) => (
            <div key={r}>
              <dt className="font-medium capitalize">{r}</dt>
              <dd className="text-muted">{roleHelp[r]}</dd>
            </div>
          ))}
        </dl>
      </aside>

      <Dialog open={leaving} onClose={() => setLeaving(false)} title="Leave this project?" description="You'll lose access to its maps until someone invites you again." size="sm">
        <div className="mt-1 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setLeaving(false)}>Stay</Button>
          <Button variant="danger" loading={busy} onClick={() => act(() => removeMember(projectId, meId))}>Leave project</Button>
        </div>
      </Dialog>
    </div>
  );
}
