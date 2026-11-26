"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/owner-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isDbConfigured } from "@/lib/menu-data";
import { notifyOwner } from "@/lib/notify";
import { sendDailySummary } from "@/lib/daily-summary";
import { RESTAURANT_NAME } from "@/lib/format";

export type ActionState = { ok?: string; error?: string } | null;

const SettingsSchema = z.object({
  takeaway_enabled: z.boolean(),
  delivery_enabled: z.boolean(),
  delivery_fee: z.coerce.number().int().min(0).max(100_000),
  delivery_min_order: z.coerce.number().int().min(0).max(1_000_000),
  late_after_minutes: z.coerce.number().int().min(5).max(180),
  notify_email: z.union([z.literal(""), z.string().trim().email().max(200)]),
  daily_summary_enabled: z.boolean(),
  bad_review_threshold: z.coerce.number().int().min(1).max(5),
});

export async function saveSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireOwner();
  if (!isDbConfigured()) return { error: "Connect Supabase first." };
  const parsed = SettingsSchema.safeParse({
    ...Object.fromEntries(form),
    takeaway_enabled: form.get("takeaway_enabled") === "on",
    delivery_enabled: form.get("delivery_enabled") === "on",
    daily_summary_enabled: form.get("daily_summary_enabled") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" · ") };
  const { error } = await createAdminClient()
    .from("restaurant_settings")
    .upsert({ id: 1, ...parsed.data, updated_at: new Date().toISOString() });
  if (error) return { error: "Could not save — run supabase/upgrade_v2.sql first." };
  revalidatePath("/owner/settings");
  return { ok: "Saved" };
}

function describe(r: Awaited<ReturnType<typeof notifyOwner>>): ActionState {
  if (r.email === "sent") return { ok: `Email sent${r.push ? ` · push sent to ${r.push} device(s)` : ""}.` };
  if (r.push) return { ok: `Push sent to ${r.push} device(s). Email not sent: ${r.detail ?? "not configured"}` };
  return { error: `Nothing sent: ${r.detail ?? "no channel configured"}` };
}

export async function sendTestAlert(): Promise<ActionState> {
  await requireOwner();
  return describe(
    await notifyOwner({
      subject: `✅ Test alert from ${RESTAURANT_NAME}`,
      text: "Owner alerts are working. You will get bad-review alerts and the nightly summary here.",
      html: "<p>Owner alerts are working. You will get bad-review alerts and the nightly summary here.</p>",
    }),
  );
}

export async function sendSummaryNow(): Promise<ActionState> {
  await requireOwner();
  return describe(await sendDailySummary());
}
