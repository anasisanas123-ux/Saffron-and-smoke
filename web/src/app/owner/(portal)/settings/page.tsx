import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/lib/owner-auth";
import { getSettings } from "@/lib/settings";
import { emailConfigured } from "@/lib/notify";
import { isDbConfigured } from "@/lib/menu-data";
import SettingsForm from "./SettingsForm";

export const metadata: Metadata = { title: "Owner · Settings" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <SettingsData />
    </Suspense>
  );
}

async function SettingsData() {
  await requireOwner();
  const settings = await getSettings();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">Settings</h1>
        <p className="text-sm text-stone-500">Ordering options, kitchen targets and owner alerts.</p>
      </div>
      {!settings.ready && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          {isDbConfigured() ? (
            <>
              <b>One-time database update needed.</b> Run <code>supabase/upgrade_v2.sql</code> in Supabase → SQL Editor, then reload.
            </>
          ) : (
            <>Supabase isn&apos;t connected, so settings can&apos;t be saved yet. The values below are the defaults.</>
          )}
        </p>
      )}
      <SettingsForm
        settings={settings}
        emailReady={emailConfigured()}
        cronReady={Boolean(process.env.CRON_SECRET)}
        fallbackEmail={process.env.OWNER_EMAIL ?? ""}
      />
    </div>
  );
}
