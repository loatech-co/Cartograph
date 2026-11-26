"use client";
import { submitWith } from "@/components/ui/submit";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Button, Field, Input, Notice } from "@/components/ui/primitives";
import { requestReset, resendConfirmation, setNewPassword, signInAny, signUp, type AuthState } from "./actions";

function Heading({ title, sub }: { title: string; sub: React.ReactNode }) {
  return (
    <div className="mb-7">
      <h1 className="text-[26px] font-semibold tracking-[-0.03em] text-text">{title}</h1>
      <p className="mt-1.5 text-sm text-muted">{sub}</p>
    </div>
  );
}

function Feedback({ state }: { state: AuthState }) {
  if (state?.notice) return <Notice tone="success">{state.notice}</Notice>;
  if (state?.error) return <Notice tone="danger">{state.error}</Notice>;
  return null;
}

export function LoginForm({ next, initialError }: { next: string; initialError?: string }) {
  const [mode, setMode] = useState<"password" | "link">("password");
  const [state, action, pending] = useActionState(signInAny, initialError ? { error: initialError } : undefined);
  const [resendState, resend, resending] = useActionState(resendConfirmation, undefined);
  return (
    <>
      <Heading title="Sign in" sub={<>New here? <Link className="font-medium text-text underline-offset-4 hover:underline" href={`/signup${next !== "/projects" ? `?next=${encodeURIComponent(next)}` : ""}`}>Create an account</Link></>} />
      <form onSubmit={submitWith(action)} className="flex flex-col gap-4" noValidate>
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="mode" value={mode} />
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.email} autoFocus spellCheck={false} />
        </Field>
        {mode === "password" ? (
          <Field label="Password" htmlFor="password" hint={<Link href="/forgot" className="hover:text-text">Forgot your password?</Link>}>
            <Input id="password" name="password" type="password" autoComplete="current-password" required />
          </Field>
        ) : null}
        <Feedback state={state} />
        <Button type="submit" variant="primary" size="lg" loading={pending} className="w-full justify-center">
          {mode === "password" ? "Sign in" : "Email me a sign-in link"}
        </Button>
      </form>
      {state?.canResend ? (
        <form action={resend} className="mt-3">
          <input type="hidden" name="email" value={state.email ?? ""} />
          <Button type="submit" variant="ghost" size="sm" loading={resending}>Resend confirmation email</Button>
          {resendState ? <div className="mt-2"><Feedback state={resendState} /></div> : null}
        </form>
      ) : null}
      <div className="my-6 flex items-center gap-3 text-xs text-subtle">
        <span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" />
      </div>
      <Button type="button" variant="secondary" size="lg" className="w-full justify-center" onClick={() => setMode(mode === "password" ? "link" : "password")}>
        {mode === "password" ? "Sign in with an email link" : "Sign in with a password"}
      </Button>
    </>
  );
}

export function SignupForm() {
  const [state, action, pending] = useActionState(signUp, undefined);
  if (state?.notice) {
    return (
      <>
        <Heading title="Check your email" sub={state.notice} />
        <Link href="/login" className="text-sm font-medium text-text underline-offset-4 hover:underline">Back to sign in</Link>
      </>
    );
  }
  return (
    <>
      <Heading title="Create your account" sub={<>Already have one? <Link className="font-medium text-text underline-offset-4 hover:underline" href="/login">Sign in</Link></>} />
      <form onSubmit={submitWith(action)} className="flex flex-col gap-4" noValidate>
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.email} autoFocus spellCheck={false} />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters.">
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
        <Feedback state={state} />
        <Button type="submit" variant="primary" size="lg" loading={pending} className="w-full justify-center">Create account</Button>
      </form>
    </>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState(requestReset, undefined);
  return (
    <>
      <Heading title="Reset your password" sub="We'll email you a link to set a new one." />
      <form onSubmit={submitWith(action)} className="flex flex-col gap-4" noValidate>
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.email} autoFocus />
        </Field>
        <Feedback state={state} />
        <Button type="submit" variant="primary" size="lg" loading={pending} className="w-full justify-center">Send reset link</Button>
      </form>
      <Link href="/login" className="mt-6 inline-block text-sm text-muted hover:text-text">Back to sign in</Link>
    </>
  );
}

export function ResetForm() {
  const [state, action, pending] = useActionState(setNewPassword, undefined);
  return (
    <>
      <Heading title="Set a new password" sub="Use at least 8 characters." />
      <form onSubmit={submitWith(action)} className="flex flex-col gap-4" noValidate>
        <Field label="New password" htmlFor="password">
          <Input id="password" name="password" type="password" autoComplete="new-password" required autoFocus />
        </Field>
        <Field label="Confirm password" htmlFor="confirm">
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        <Feedback state={state} />
        <Button type="submit" variant="primary" size="lg" loading={pending} className="w-full justify-center">Save password</Button>
      </form>
    </>
  );
}
