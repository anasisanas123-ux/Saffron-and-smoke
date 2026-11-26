"use client";

import { useActionState } from "react";
import type { RestaurantSettings } from "@/lib/types";
import EnablePush from "@/components/EnablePush";
import { saveSettings, sendSummaryNow, sendTestAlert, type ActionState } from "./actions";

const input = "w-full rounded-xl border border-stone-200 px-3 py-2 outline-none focus:border-amber-500";

function Result({ state }: { state: ActionState }) {
  if (!state) return null;
  return <p className={`text-sm ${state.error ? "text-red-600" : "text-green-700"}`}>{state.error ?? `✓ ${state.ok}`}</p>;
}

function Toggle({ name, label, hint, defaultChecked }: { name: string; label: string; hint?: string; defaultChecked: boolean }) {
  return (
    <label className="flex items-start gap-3">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-1 h-4 w-4 accent-amber-600" />
      <span>
        <span className="block text-sm font-medium text-stone-800">{label}</span>
        {hint && <span className="block text-xs text-stone-500">{hint}</span>}
      </span>
    </label>
  );
}

export default function SettingsForm({
  settings,
  emailReady,
  cronReady,
  fallbackEmail,
}: {
  settings: RestaurantSettings;
  emailReady: boolean;
  cronReady: boolean;
  fallbackEmail: string;
}) {
  const [saved, save, saving] = useActionState(saveSettings, null);
  const [test, runTest, testing] = useActionState(sendTestAlert, null);
  const [summary, runSummary, summarizing] = useActionState(sendSummaryNow, null);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <form action={save} className="space-y-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
        <section className="space-y-3">
          <h2 className="font-semibold text-stone-900">🥡 Takeaway & 🛵 delivery</h2>
          <Toggle name="takeaway_enabled" label="Accept takeaway orders" hint="Customers without a table QR can order and pick up." defaultChecked={settings.takeaway_enabled} />
          <Toggle name="delivery_enabled" label="Accept delivery orders" hint="Asks for name, phone and address." defaultChecked={settings.delivery_enabled} />
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              <span className="mb-1 block text-stone-600">Delivery fee (Rs)</span>
              <input name="delivery_fee" type="number" min={0} defaultValue={settings.delivery_fee} className={input} />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-stone-600">Minimum order for delivery (Rs)</span>
              <input name="delivery_min_order" type="number" min={0} defaultValue={settings.delivery_min_order} className={input} />
            </label>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-stone-900">⏱️ Kitchen</h2>
          <label className="block text-sm">
            <span className="mb-1 block text-stone-600">An order is late after (minutes)</span>
            <input name="late_after_minutes" type="number" min={5} max={180} defaultValue={settings.late_after_minutes} className={input} />
            <span className="mt-1 block text-xs text-stone-500">Late tickets turn red on the kitchen screen and count as late in Analytics.</span>
          </label>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-stone-900">📧 Owner alerts</h2>
          <label className="block text-sm">
            <span className="mb-1 block text-stone-600">Send alerts to this email</span>
            <input name="notify_email" type="email" defaultValue={settings.notify_email} placeholder={fallbackEmail || "owner@example.com"} className={input} />
          </label>
          <Toggle name="daily_summary_enabled" label="Nightly summary email" hint="Sent every night at 11 pm (Pakistan time)." defaultChecked={settings.daily_summary_enabled} />
          <label className="block text-sm">
            <span className="mb-1 block text-stone-600">Alert me instantly when a review is</span>
            <select name="bad_review_threshold" defaultValue={settings.bad_review_threshold} className={input}>
              <option value={1}>1★</option>
              <option value={2}>2★ or lower</option>
              <option value={3}>3★ or lower</option>
            </select>
          </label>
        </section>

        <div className="flex items-center gap-3">
          <button disabled={saving} className="rounded-xl bg-amber-600 px-5 py-2.5 font-semibold text-white disabled:opacity-60">
            {saving ? "Saving…" : "Save settings"}
          </button>
          <Result state={saved} />
        </div>
      </form>

      <div className="space-y-4">
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
          <h2 className="font-semibold text-stone-900">Test your alerts</h2>
          <ul className="space-y-1 text-sm">
            <li>{emailReady ? "✅" : "❌"} Email service {emailReady ? "connected" : "— add RESEND_API_KEY in Vercel"}</li>
            <li>{cronReady ? "✅" : "❌"} Nightly schedule {cronReady ? "ready" : "— add CRON_SECRET in Vercel"}</li>
            <li>⏳ WhatsApp — coming later (the alerts are ready for it)</li>
          </ul>
          <div className="flex flex-wrap gap-2">
            <form action={runTest}>
              <button disabled={testing} className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                {testing ? "Sending…" : "Send test alert"}
              </button>
            </form>
            <form action={runSummary}>
              <button disabled={summarizing} className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-stone-800 ring-1 ring-stone-300 disabled:opacity-60">
                {summarizing ? "Sending…" : "Send today’s summary now"}
              </button>
            </form>
          </div>
          <Result state={test} />
          <Result state={summary} />
        </section>

        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
          <h2 className="font-semibold text-stone-900">📱 Owner app on your phone</h2>
          <p className="text-sm text-stone-600">
            Open this page on your phone and choose <b>Add to Home screen</b> (Android: ⋮ menu · iPhone: Share button). Then turn on notifications to get
            alerts on the phone too.
          </p>
          <EnablePush audience="owner" />
        </section>
      </div>
    </div>
  );
}
