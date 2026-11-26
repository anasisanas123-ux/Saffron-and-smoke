import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { getSettings } from "@/lib/settings";
import { sendDailySummary } from "@/lib/daily-summary";

// Vercel Cron calls this every night (see vercel.json) with "Authorization: Bearer <CRON_SECRET>".
export async function GET(req: Request) {
  const expected = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(expected ?? "");
  const b = Buffer.from(got);
  if (!expected || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const settings = await getSettings();
  if (!settings.daily_summary_enabled) return NextResponse.json({ skipped: "Daily summary is turned off in Owner → Settings" });
  return NextResponse.json(await sendDailySummary());
}
