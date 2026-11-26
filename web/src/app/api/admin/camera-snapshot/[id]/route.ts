import { NextResponse } from "next/server";
import { getStaff } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Serves a camera snapshot to admins only (the bucket is private). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (staff?.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "bad id" }, { status: 400 });

  const { data, error } = await createAdminClient().storage.from("camera-snapshots").download(`${id}.jpg`);
  if (error || !data) return NextResponse.json({ error: "no snapshot yet" }, { status: 404 });

  return new NextResponse(data, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" },
  });
}
