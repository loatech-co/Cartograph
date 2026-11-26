"use client";
import { submitWith } from "@/components/ui/submit";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Field, Input, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm";
import { deleteProject, setArchived, updateProject, type ActionResult } from "../../../actions";

type P = { id: string; name: string; baseUrl: string | null; description: string | null; archived: boolean };

export function ProjectSettings({ project }: { project: P }) {
  const router = useRouter();
  const toast = useToast();
  const [state, action, pending] = useActionState<ActionResult | undefined, FormData>(updateProject.bind(null, project.id), undefined);
  const [busy, start] = useTransition();
  const [deleting, setDeleting] = useState(false);
  const [confirmUi, ask] = useConfirm();
  const [confirm, setConfirm] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const err = state && !state.ok ? state : null;

  useEffect(() => {
    if (state?.ok) toast({ message: state.message ?? "Saved.", tone: "success" });
  }, [state, toast]);

  return (
    <div className="max-w-2xl space-y-8">
      <Card className="p-6">
        <h2 className="text-[15px] font-semibold">General</h2>
        <form onSubmit={submitWith(action)} className="mt-5 flex flex-col gap-4" noValidate>
          <Field label="Name" htmlFor="name" error={err?.field === "name" ? err.error : null}>
            <Input id="name" name="name" defaultValue={project.name} maxLength={80} required disabled={project.archived} />
          </Field>
          <Field label="Base URL" htmlFor="baseUrl" hint="Used by the CLI when cartograph.json doesn't set one." error={err?.field === "baseUrl" ? err.error : null}>
            <Input id="baseUrl" name="baseUrl" defaultValue={project.baseUrl ?? ""} inputMode="url" spellCheck={false} disabled={project.archived} />
          </Field>
          <Field label="Description" htmlFor="description">
            <Textarea id="description" name="description" defaultValue={project.description ?? ""} maxLength={500} className="min-h-16" disabled={project.archived} />
          </Field>
          {err && !err.field ? <p role="alert" className="text-sm text-danger">{err.error}</p> : null}
          <div>
            <Button type="submit" variant="primary" loading={pending} disabled={project.archived}>Save changes</Button>
          </div>
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="text-[15px] font-semibold">{project.archived ? "Restore project" : "Archive project"}</h2>
        <p className="mt-1 text-sm text-muted">
          {project.archived ? "Make it editable again for editors and agents." : "Keeps everything but makes it read-only. Agents get PROJECT_ARCHIVED when they try to write."}
        </p>
        <Button
          className="mt-4"
          loading={busy}
          onClick={async () => {
            if (!project.archived && !(await ask({ title: `Archive ${project.name}?`, body: "Everyone, agents included, can still view it but nobody can edit it until an owner restores it.", confirm: "Archive project" }))) return;
            start(async () => {
              const r = await setArchived(project.id, !project.archived);
              toast({ message: r.ok ? r.message ?? "Done." : r.error, tone: r.ok ? "success" : "danger" });
              router.refresh();
            });
          }}
        >
          {project.archived ? "Restore project" : "Archive project"}
        </Button>
      </Card>

      <Card className="border-danger/30 p-6">
        <h2 className="text-[15px] font-semibold text-danger">Delete project</h2>
        <p className="mt-1 text-sm text-muted">Deletes every map, screen, capture, comment, version and share link in this project. This can&apos;t be undone.</p>
        <Button variant="danger" className="mt-4" onClick={() => setDeleting(true)}>Delete project</Button>
      </Card>

      {confirmUi}
      <Dialog open={deleting} onClose={() => setDeleting(false)} title={`Delete ${project.name}?`} description={<>Type <strong className="text-text">{project.name}</strong> to confirm.</>} size="sm">
        <Input aria-label="Project name" value={confirm} onChange={(e) => { setConfirm(e.target.value); setDeleteError(null); }} autoFocus aria-invalid={!!deleteError} />
        {deleteError ? <p role="alert" className="mt-2 text-[13px] text-danger">{deleteError}</p> : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleting(false)}>Cancel</Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={confirm.trim() !== project.name}
            onClick={() =>
              start(async () => {
                const r = await deleteProject(project.id, confirm);
                if (!r.ok) setDeleteError(r.error);
              })
            }
          >
            Delete forever
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
