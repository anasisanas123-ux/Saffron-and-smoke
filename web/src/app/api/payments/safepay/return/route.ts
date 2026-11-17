import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyRedirectSignature } from "@/lib/safepay";
import { siteUrl } from "@/lib/format";

/**
 * Safepay sends the customer back here after paying, with `order_id`, `tracker`
 * and `sig`. We verify sig = HMAC-SHA256(tracker, v1Secret) before marking paid.
 * Handles both GET (query string) and POST (form body).
 */
async function handle(params: URLSearchParams) {
  const orderId = params.get("order_id") ?? "";
  const tracker = params.get("tracker") ?? "";
  const sig = params.get("sig") ?? "";

  const db = createAdminClient();
  const { data: order } = /^[0-9a-f-]{36}$/i.test(orderId)
    ? await db.from("orders").select("id, view_key, safepay_tracker, payment_status").eq("id", orderId).maybeSingle()
    : { data: null };

  if (!order) return NextResponse.redirect(`${siteUrl()}/menu?payment=error`, 303);

  const orderUrl = `${siteUrl()}/order/${order.id}?key=${order.view_key}`;
  const valid = order.safepay_tracker === tracker && verifyRedirectSignature(tracker, sig);

  if (!valid) {
    console.warn("Safepay return with invalid signature", { orderId, tracker });
    return NextResponse.redirect(`${orderUrl}&payment=unverified`, 303);
  }

  if (order.payment_status !== "paid") {
    await db
      .from("orders")
      .update({ payment_status: "paid", status: "confirmed", paid_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("payment_status", "unpaid");
  }
  return NextResponse.redirect(`${orderUrl}&payment=success`, 303);
}

export async function GET(req: Request) {
  return handle(new URL(req.url).searchParams);
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const form = await req.formData().catch(() => null);
  const params = new URLSearchParams(url.search);
  form?.forEach((v, k) => typeof v === "string" && params.set(k, v));
  return handle(params);
}
