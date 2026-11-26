import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { visionAuthorized } from "@/lib/vision-auth";

/**
 * The camera PC uploads one still picture (JPEG body) so admins can draw table
 * zones on it. Only sent when an admin asks for it. Stored in a private bucket.
 * POST /api/vision/snapshot?camera=<uuid>
 */
export async function POST(req: Request) {
  if (!visionAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const id = new URL(req.url).searchParams.get("camera") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "bad camera id" }, { status: 400 });

  const body = new Uint8Array(await req.arrayBuffer());
  if (body.length < 100 || body.length > 4_000_000 || body[0] !== 0xff || body[1] !== 0xd8) {
    return NextResponse.json({ error: "expected a JPEG under 4 MB" }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: cam } = await db.from("cameras").select("id").eq("id", id).maybeSingle();
  if (!cam) return NextResponse.json({ error: "unknown camera" }, { status: 404 });

  const { error } = await db.storage.from("camera-snapshots").upload(`${id}.jpg`, body, { contentType: "image/jpeg", upsert: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await db.from("cameras").update({ snapshot_at: new Date().toISOString() }).eq("id", id);
  return NextResponse.json({ ok: true });
}
