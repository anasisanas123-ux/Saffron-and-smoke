import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Called by the camera service (vision/table_watcher.py) running in the restaurant.
 * Auth: "Authorization: Bearer <VISION_API_KEY>"
 */
const Body = z.object({
  updates: z
    .array(
      z.object({
        code: z.string().min(1).max(20),
        status: z.enum(["free", "occupied", "needs_cleaning"]),
        people: z.number().int().min(0).max(50),
      }),
    )
    .max(200),
});

function authorized(req: Request): boolean {
  const expected = process.env.VISION_API_KEY;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!expected || !got) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(got);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const db = createAdminClient();
  const codes = parsed.data.updates.map((u) => u.code);
  const { data: current } = await db.from("restaurant_tables").select("code, status").in("code", codes);
  const currentByCode = new Map((current ?? []).map((t) => [t.code, t.status as string]));
  const now = new Date().toISOString();

  const results = await Promise.all(
    parsed.data.updates.map(async (u) => {
      const prev = currentByCode.get(u.code);
      if (prev === undefined) return { code: u.code, ok: false, error: "unknown table code" };

      // A manually "reserved" table stays reserved until someone actually sits down.
      const nextStatus = prev === "reserved" && u.status !== "occupied" ? "reserved" : u.status;
      const patch: Record<string, unknown> = { people_count: u.people, camera_last_seen: now };
      if (nextStatus !== prev) {
        Object.assign(patch, { status: nextStatus, status_source: "camera", status_updated_at: now });
      }
      const { error } = await db.from("restaurant_tables").update(patch).eq("code", u.code);
      return { code: u.code, ok: !error };
    }),
  );

  return NextResponse.json({ results });
}
