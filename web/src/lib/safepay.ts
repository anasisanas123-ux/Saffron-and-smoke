import "server-only";
import crypto from "node:crypto";

/**
 * Minimal Safepay (Pakistan) client, mirroring the official @sfpy/node-sdk:
 *  1. POST /order/v1/init           -> returns a tracker token
 *  2. redirect customer to checkout -> ?beacon=<token>&order_id=...&redirect_url=...
 *  3. Safepay redirects back with `tracker` + `sig`; sig = HMAC-SHA256(tracker, v1Secret)
 *  4. Webhook (optional): header x-sfpy-signature = HMAC-SHA512(JSON(body.data), webhookSecret)
 */

type Env = "sandbox" | "production";

const ENV = (process.env.SAFEPAY_ENVIRONMENT ?? "sandbox") as Env;
const API = ENV === "production" ? "https://api.getsafepay.com" : "https://sandbox.api.getsafepay.com";
const CHECKOUT = ENV === "production" ? "https://getsafepay.com/checkout" : "https://sandbox.api.getsafepay.com/checkout";

export function safepayConfigured(): boolean {
  return Boolean(process.env.SAFEPAY_API_KEY && process.env.SAFEPAY_V1_SECRET);
}

export async function createSafepayPayment(amountPkr: number): Promise<string> {
  const res = await fetch(`${API}/order/v1/init`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client: process.env.SAFEPAY_API_KEY,
      amount: amountPkr,
      currency: "PKR",
      environment: ENV,
    }),
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  const token: string | undefined = json?.data?.token;
  if (!res.ok || !token) {
    throw new Error(`Safepay init failed (${res.status}): ${JSON.stringify(json?.status ?? json)}`);
  }
  return token;
}

export function safepayCheckoutUrl(opts: { token: string; orderId: string; redirectUrl: string; cancelUrl: string }): string {
  const params = new URLSearchParams({
    beacon: opts.token,
    cancel_url: opts.cancelUrl,
    env: ENV,
    order_id: opts.orderId,
    redirect_url: opts.redirectUrl,
    source: "custom",
    webhooks: String(Boolean(process.env.SAFEPAY_WEBHOOK_SECRET)),
  });
  return `${CHECKOUT}?${params}`;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export function verifyRedirectSignature(tracker: string, sig: string): boolean {
  const secret = process.env.SAFEPAY_V1_SECRET;
  if (!secret || !tracker || !sig) return false;
  const expected = crypto.createHmac("sha256", secret).update(tracker).digest("hex");
  return safeEqual(expected, sig);
}

export function verifyWebhookSignature(data: unknown, signature: string | null): boolean {
  const secret = process.env.SAFEPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = crypto.createHmac("sha512", secret).update(Buffer.from(JSON.stringify(data))).digest("hex");
  return safeEqual(expected, signature);
}
