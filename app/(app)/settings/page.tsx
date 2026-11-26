import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { AccountSettings } from "./account-settings";
import { SettingsNav } from "./settings-nav";

export const metadata: Metadata = { title: "Account" };

export default async function SettingsPage() {
  const { profile } = await requireUser();
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-[-0.03em]">Settings</h1>
      <SettingsNav />
      <AccountSettings email={profile.email} displayName={profile.display_name ?? ""} />
    </div>
  );
}
