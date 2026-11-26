import "server-only";
import { getSettings } from "@/lib/settings";
import { sendPush } from "@/lib/push";
import { RESTAURANT_NAME, siteUrl } from "@/lib/format";

/**
 * Owner notifications (nightly summary, bad-review alerts).
 * Channels: email now (Resend), WhatsApp later — add it in `sendWhatsApp` below
 * and every alert will go out on both without touching the callers.
 */
export interface OwnerMessage {
  subject: string;
  text: string; // plain text: used for WhatsApp and as the email fallback
  html?: string;
  url?: string; // link for push notifications
}

export interface NotifyResult {
  email: "sent" | "skipped" | "failed";
  whatsapp: "sent" | "skipped" | "failed";
  push: number;
  detail?: string;
}

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

async function ownerEmail(): Promise<string> {
  const s = await getSettings();
  return (s.notify_email || process.env.OWNER_EMAIL || "").trim();
}

async function sendEmail(to: string, msg: OwnerMessage): Promise<{ ok: boolean; detail?: string }> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || `${RESTAURANT_NAME} <onboarding@resend.dev>`,
      to: [to],
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
    }),
  });
  if (res.ok) return { ok: true };
  return { ok: false, detail: `Email provider said ${res.status}: ${(await res.text()).slice(0, 200)}` };
}

/** Placeholder for the WhatsApp Cloud API (needs approved message templates). */
async function sendWhatsApp(msg: OwnerMessage): Promise<"sent" | "skipped" | "failed"> {
  if (!process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_ID || !process.env.OWNER_WHATSAPP) return "skipped";
  // TODO: POST https://graph.facebook.com/v20.0/{WHATSAPP_PHONE_ID}/messages with an approved template.
  void msg;
  return "skipped";
}

/** Sends to every configured channel. Never throws. */
export async function notifyOwner(msg: OwnerMessage): Promise<NotifyResult> {
  const result: NotifyResult = { email: "skipped", whatsapp: "skipped", push: 0 };
  try {
    const to = await ownerEmail();
    if (emailConfigured() && to) {
      const r = await sendEmail(to, msg);
      result.email = r.ok ? "sent" : "failed";
      result.detail = r.detail;
    } else {
      result.detail = !emailConfigured() ? "RESEND_API_KEY is not set" : "No owner email set (Owner portal → Settings)";
    }
    result.whatsapp = await sendWhatsApp(msg);
    result.push = await sendPush({ audience: "owner" }, { title: msg.subject, body: msg.text.slice(0, 180), url: msg.url ?? `${siteUrl()}/owner` });
  } catch (e) {
    console.error("notifyOwner failed", e);
    result.detail = String(e);
  }
  return result;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
