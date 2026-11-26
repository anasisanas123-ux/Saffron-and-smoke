import "server-only";
import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";
import { isDbConfigured } from "@/lib/menu-data";
import type { StaffRole } from "@/lib/types";

export interface PushPayload {
  title: string;
  body: string;
  url?: string; // opened when the notification is tapped
  tag?: string; // same tag replaces an older notification
}

export function pushConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && isDbConfigured());
}

/**
 * Send a push notification to installed staff/owner devices.
 * `roles` limits staff pushes to e.g. ["kitchen", "admin"]. Never throws.
 */
export async function sendPush(target: { audience: "staff" | "owner"; roles?: StaffRole[] }, payload: PushPayload): Promise<number> {
  if (!pushConfigured()) return 0;
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || "mailto:owner@example.com",
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
      process.env.VAPID_PRIVATE_KEY!,
    );
    const db = createAdminClient();
    let q = db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("audience", target.audience);
    if (target.roles?.length) q = q.in("role", target.roles);
    const { data: subs, error } = await q;
    if (error || !subs?.length) return 0;

    const body = JSON.stringify(payload);
    const gone: string[] = [];
    let sent = 0;
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 600 });
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) gone.push(s.id); // device unsubscribed
        }
      }),
    );
    if (gone.length) await db.from("push_subscriptions").delete().in("id", gone);
    return sent;
  } catch (e) {
    console.error("push failed", e);
    return 0;
  }
}
