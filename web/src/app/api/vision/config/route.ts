import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { visionAuthorized } from "@/lib/vision-auth";

/**
 * The camera PC polls this every ~20 s to get the cameras, table zones and
 * detection settings that admins set up in Staff → Cameras.
 * Auth: "Authorization: Bearer <VISION_API_KEY>"
 */
export async function GET(req: Request) {
  if (!visionAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const db = createAdminClient();
  const agentInfo = (req.headers.get("x-agent-info") ?? "").slice(0, 200);
  const [{ data: cameras, error }, { data: tables }, { data: settings }] = await Promise.all([
    db.from("cameras").select("id, name, source, enabled, zones, snapshot_at, snapshot_requested_at").order("created_at"),
    db.from("restaurant_tables").select("id, code"),
    db.from("vision_settings").select("free_after_seconds, occupied_min_frames, confidence, detect_leftovers").eq("id", 1).maybeSingle(),
    db.from("vision_settings").update({ agent_last_seen: new Date().toISOString(), agent_info: agentInfo }).eq("id", 1),
  ]);
  if (error) return NextResponse.json({ error: "Camera tables missing — run supabase/cameras.sql" }, { status: 500 });

  const codeById = new Map((tables ?? []).map((t) => [t.id as string, t.code as string]));
  type Zone = { table_id: string; polygon: [number, number][] };

  return NextResponse.json({
    settings: settings ?? {},
    cameras: (cameras ?? [])
      .filter((c) => c.enabled)
      .map((c) => ({
        id: c.id,
        name: c.name,
        source: c.source,
        zones: ((c.zones ?? []) as Zone[])
          .filter((z) => codeById.has(z.table_id) && z.polygon?.length >= 3)
          .map((z) => ({ code: codeById.get(z.table_id), polygon: z.polygon })),
        // ask the PC for a fresh picture when an admin pressed "Refresh snapshot" (or none exists yet)
        snapshot_wanted: !c.snapshot_at || (!!c.snapshot_requested_at && c.snapshot_requested_at > c.snapshot_at),
      })),
  });
}
