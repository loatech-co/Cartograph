import type { Metadata } from "next";
import { safeNext } from "@/lib/safe-next";
import { Suspense } from "react";
import { LoginForm } from "../forms";
import { NoticeFromQuery } from "@/components/app/notice-from-query";

export const metadata: Metadata = { title: "Sign in" };

const errors: Record<string, string> = {
  link: "That sign-in link expired or was already used. Ask for a new one.",
  session: "Your session ended. Sign in again.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : null);
  const error = typeof sp.error === "string" ? errors[sp.error] : undefined;
  return (
    <>
      <Suspense>
        <NoticeFromQuery />
      </Suspense>
      <LoginForm next={next} initialError={error} />
    </>
  );
}
