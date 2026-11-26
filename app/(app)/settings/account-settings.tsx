"use client";
import { submitWith } from "@/components/ui/submit";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Button, Card, Field, Input } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { changePassword, deleteAccount, updateProfile, type ActionResult } from "../actions";
import { signOut } from "@/app/(auth)/actions";

export function AccountSettings({ email, displayName }: { email: string; displayName: string }) {
  const toast = useToast();
  const [profileState, profileAction, savingProfile] = useActionState<ActionResult | undefined, FormData>(updateProfile, undefined);
  const [pwState, pwAction, savingPw] = useActionState<ActionResult | undefined, FormData>(changePassword, undefined);
  const pwForm = useRef<HTMLFormElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => {
    if (profileState?.ok) toast({ message: "Profile saved.", tone: "success" });
    else if (profileState && !profileState.ok) toast({ message: profileState.error, tone: "danger" });
  }, [profileState, toast]);
  useEffect(() => {
    if (pwState?.ok) {
      toast({ message: "Password changed.", tone: "success" });
      pwForm.current?.reset();
    }
  }, [pwState, toast]);
  const pwErr = pwState && !pwState.ok ? pwState : null;

  return (
    <div className="max-w-2xl space-y-8">
      <Card className="p-6">
        <h2 className="text-[15px] font-semibold">Profile</h2>
        <form onSubmit={submitWith(profileAction)} className="mt-5 flex flex-col gap-4">
          <Field label="Email" htmlFor="email" hint="Your sign-in email can't be changed yet.">
            <Input id="email" value={email} disabled readOnly />
          </Field>
          <Field label="Name" htmlFor="displayName" hint="Shown to people in your projects.">
            <Input id="displayName" name="displayName" defaultValue={displayName} maxLength={80} autoComplete="name" />
          </Field>
          <div><Button type="submit" variant="primary" loading={savingProfile}>Save</Button></div>
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="text-[15px] font-semibold">Password</h2>
        <form ref={pwForm} onSubmit={submitWith(pwAction)} className="mt-5 flex flex-col gap-4" noValidate>
          <Field label="New password" htmlFor="password" error={pwErr?.field === "password" ? pwErr.error : null} hint="At least 8 characters.">
            <Input id="password" name="password" type="password" autoComplete="new-password" aria-invalid={pwErr?.field === "password"} />
          </Field>
          <Field label="Confirm new password" htmlFor="confirm" error={pwErr?.field === "confirm" ? pwErr.error : null}>
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" aria-invalid={pwErr?.field === "confirm"} />
          </Field>
          <div><Button type="submit" variant="primary" loading={savingPw}>Change password</Button></div>
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="text-[15px] font-semibold">Sessions</h2>
        <p className="mt-1 text-sm text-muted">Sign out on every browser and device. API tokens keep working; revoke them separately.</p>
        <form action={signOut} className="mt-4">
          <input type="hidden" name="scope" value="global" />
          <Button type="submit">Sign out everywhere</Button>
        </form>
      </Card>

      <Card className="border-danger/30 p-6">
        <h2 className="text-[15px] font-semibold text-danger">Delete account</h2>
        <p className="mt-1 text-sm text-muted">Projects only you are in are deleted with their maps and captures. If you own a project with other members, make someone else an owner first.</p>
        <Button variant="danger" className="mt-4" onClick={() => setDeleting(true)}>Delete account</Button>
      </Card>

      <Dialog open={deleting} onClose={() => setDeleting(false)} title="Delete your account?" description={<>Type <strong className="text-text">{email}</strong> to confirm. This can&apos;t be undone.</>} size="sm">
        <Input aria-label="Your email" value={confirm} onChange={(e) => { setConfirm(e.target.value); setDeleteError(null); }} autoFocus aria-invalid={!!deleteError} />
        {deleteError ? <p role="alert" className="mt-2 text-[13px] text-danger">{deleteError}</p> : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleting(false)}>Cancel</Button>
          <Button variant="danger" loading={busy} disabled={confirm.trim().toLowerCase() !== email.toLowerCase()} onClick={() => start(async () => { const r = await deleteAccount(confirm); if (!r.ok) setDeleteError(r.error); })}>
            Delete account
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
