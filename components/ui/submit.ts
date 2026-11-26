"use client";
import { startTransition, type FormEvent } from "react";

/**
 * Submit a form to a useActionState dispatcher without React's automatic form reset, so a
 * validation error never wipes what the person typed.
 */
export const submitWith = (dispatch: (fd: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  startTransition(() => dispatch(fd));
};
