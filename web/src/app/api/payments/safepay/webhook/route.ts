import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyWebhookSignature } from "@/lib/safepay";

/**
 * Safepay server-to-server notification. This is the backup path for when the
 * customer pays but closes the browser before being redirected back.
 * Configure the URL in Safepay dashboard → Developers → Webhooks:
 *   https://<your-app>.vercel.app/api/payments/safepay/webhook
 *
 * NOTE: test this in sandbox and check the logged payload — Safepay's exact
 * event shape may differ by account version; adjust findTracker/isPaid if needed.
 */
function findTracker(data: Record<string, unknown>): string | null {
  const candidates = [data.tracker, data.token, (data.notification as Record<string, unknown>)?.tracker];
  for (const c of candidates) {
    if (typeof c === "string") return c;
    if (c && typeof c === "object" && typeof (c as { token?: unknown }).token === "string") return (c as { token: string }).token;
  }
  return null;
}

function isPaid(payload: unknown): boolean {
  const text = JSON.stringify(payload).toLowerCase();
  if (/fail|declin|cancel|refund/.test(text)) return false;
  return /\bpaid\b|succeeded|success|completed|tracker_ended/.test(text);
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.data) return NextResponse.json({ error: "bad payload" }, { status: 400 });

  if (!verifyWebhookSignature(body.data, req.headers.get("x-sfpy-signature"))) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  console.log("Safepay webhook", JSON.stringify(body).slice(0, 2000));
  const tracker = findTracker(body.data);
  if (!tracker) return NextResponse.json({ ok: true, ignored: "no tracker" });

  const db = createAdminClient();
  if (isPaid(body)) {
    await db
      .from("orders")
      .update({ payment_status: "paid", status: "confirmed", paid_at: new Date().toISOString() })
      .eq("safepay_tracker", tracker)
      .eq("payment_status", "unpaid");
  }
  return NextResponse.json({ ok: true });
}
