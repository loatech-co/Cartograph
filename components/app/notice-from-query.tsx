"use client";
import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useToast } from "@/components/ui/toast";

const messages: Record<string, string> = {
  "project-deleted": "Project deleted.",
  "left-project": "You left the project.",
  "password-updated": "Password updated.",
  "account-deleted": "Your account was deleted.",
};

/** Shows ?notice=… once as a toast, then cleans the URL. */
export function NoticeFromQuery() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const notice = params.get("notice");
  useEffect(() => {
    if (!notice || !messages[notice]) return;
    toast({ message: messages[notice], tone: "success" });
    const rest = new URLSearchParams(params);
    rest.delete("notice");
    router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false });
  }, [notice, params, pathname, router, toast]);
  return null;
}
