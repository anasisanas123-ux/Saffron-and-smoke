import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStaff } from "@/lib/supabase/server";
import { isOwner } from "@/lib/owner-auth";
import { pushConfigured, sendPush } from "@/lib/push";

const Schema = z.object({
  audience: z.enum(["staff", "owner"]),
  subscription: z.object({
    endpoint: z.string().url().max(1000),
    keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(5).max(100) }),
  }),
});

/** Save this device for push notifications. Staff must be signed in; the owner must be in the owner portal. */
export async function POST(req: Request) {
  if (!pushConfigured()) return NextResponse.json({ error: "Push notifications are not set up on the server (VAPID keys missing)." }, { status: 503 });
  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
  const { audience, subscription } = parsed.data;

  let userId: string | null = null;
  let role = "";
  if (audience === "staff") {
    const staff = await getStaff();
    if (!staff) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    userId = staff.user_id;
    role = staff.role;
  } else if (!(await isOwner())) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const { error } = await createAdminClient()
    .from("push_subscriptions")
    .upsert(
      { endpoint: subscription.endpoint, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth, audience, user_id: userId, role },
      { onConflict: "endpoint" },
    );
  if (error) {
    console.error(error);
    return NextResponse.json({ error: "Run supabase/upgrade_v2.sql first." }, { status: 500 });
  }
  if (new URL(req.url).searchParams.get("test") === "1") {
    await sendPush(audience === "staff" ? { audience, roles: [role as "admin"] } : { audience }, { title: "Notifications are on ✅", body: "You will get alerts on this device." });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const body = (await req.json().catch(() => null)) as { endpoint?: string } | null;
  if (!body?.endpoint) return NextResponse.json({ error: "Missing endpoint" }, { status: 400 });
  if (!(await getStaff()) && !(await isOwner())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  await createAdminClient().from("push_subscriptions").delete().eq("endpoint", body.endpoint);
  return NextResponse.json({ ok: true });
}
