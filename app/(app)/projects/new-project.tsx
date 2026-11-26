"use client";
import { submitWith } from "@/components/ui/submit";
import { useActionState, useState } from "react";
import { Plus } from "lucide-react";
import { Button, Field, Input, Textarea } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { createProject, type ActionResult } from "../actions";

export function NewProjectButton({ primary }: { primary?: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionResult<{ id: string }> | undefined, FormData>(createProject, undefined);
  const err = state && !state.ok ? state : null;
  return (
    <>
      <Button variant={primary ? "accent" : "primary"} size={primary ? "lg" : "md"} onClick={() => setOpen(true)}>
        <Plus size={16} /> New project
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New project" description="A project is one product. You can add more maps to it later.">
        <form onSubmit={submitWith(action)} id="new-project" className="flex flex-col gap-4" noValidate>
          <Field label="Name" htmlFor="name" error={err?.field === "name" ? err.error : null}>
            <Input id="name" name="name" placeholder="AutoPouncer" required maxLength={80} autoFocus aria-invalid={err?.field === "name"} />
          </Field>
          <Field label="Base URL" htmlFor="baseUrl" hint="Where the app runs. localhost works for local maps." error={err?.field === "baseUrl" ? err.error : null}>
            <Input id="baseUrl" name="baseUrl" placeholder="http://localhost:5173" inputMode="url" spellCheck={false} aria-invalid={err?.field === "baseUrl"} />
          </Field>
          <Field label="Description" htmlFor="description" hint="Optional.">
            <Textarea id="description" name="description" maxLength={500} className="min-h-16" />
          </Field>
          {err && !err.field ? <p role="alert" className="text-sm text-danger">{err.error}</p> : null}
        </form>
        <div className="-mx-5 mt-5 flex justify-end gap-2 border-t border-border px-5 pt-4">
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="primary" type="submit" form="new-project" loading={pending}>Create project</Button>
        </div>
      </Dialog>
    </>
  );
}
