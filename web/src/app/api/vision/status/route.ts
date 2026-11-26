import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { visionAuthorized } from "@/lib/vision-auth";

/** The camera PC reports whether each camera stream is working. */
const Body = z.object({
  cameras: z
    .array(
      z.object({
        id: z.uuid(),
        online: z.boolean(),
        message: z.string().max(300).default(""),
        width: z.number().int().positive().max(10000).optional(),
        height: z.number().int().positive().max(10000).optional(),
      }),
    )
    .max(64),
});

export async function POST(req: Request) {
  if (!visionAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const db = createAdminClient();
  const now = new Date().toISOString();
  await Promise.all(
    parsed.data.cameras.map((c) =>
      db
        .from("cameras")
        .update({
          status: c.online ? "online" : "offline",
          status_message: c.message,
          ...(c.online ? { last_seen: now } : {}),
          ...(c.width && c.height ? { frame_width: c.width, frame_height: c.height } : {}),
        })
        .eq("id", c.id),
    ),
  );
  return NextResponse.json({ ok: true });
}
