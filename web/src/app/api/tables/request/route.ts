import { after, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { isDbConfigured } from "@/lib/menu-data";
import { sendPush } from "@/lib/push";

const Schema = z.object({
  kind: z.enum(["waiter", "bill"]),
  // from the menu (table QR) or from the order page (order id + secret key)
  tableToken: z.string().min(1).max(64).optional(),
  orderId: z.string().regex(/^[0-9a-f-]{36}$/i).optional(),
  key: z.string().min(1).max(64).optional(),
});

/** Customer taps "Call waiter" or "Request bill". Staff see it live on the floor screen. */
export async function POST(req: Request) {
  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { kind, tableToken, orderId, key } = parsed.data;
  if (!isDbConfigured()) return NextResponse.json({ ok: true, demo: true });

  const db = createAdminClient();
  let table: { id: string; label: string } | null = null;
  let order: string | null = null;
  if (tableToken) {
    const { data } = await db.from("restaurant_tables").select("id, label").eq("qr_token", tableToken).maybeSingle();
    table = data;
  } else if (orderId && key) {
    const { data } = await db.from("orders").select("id, view_key, restaurant_tables(id, label)").eq("id", orderId).maybeSingle();
    const t = data?.restaurant_tables as unknown as { id: string; label: string } | null;
    if (data && data.view_key === key && t) {
      table = t;
      order = data.id;
    }
  }
  if (!table) return NextResponse.json({ error: "Please scan the QR code on your table." }, { status: 400 });

  const { error } = await db.from("table_requests").insert({ table_id: table.id, order_id: order, kind });
  if (error?.code === "23505") return NextResponse.json({ ok: true, already: true }); // already waiting
  if (error) {
    console.error(error);
    return NextResponse.json({ error: "Could not reach the staff — please wave to a waiter." }, { status: 500 });
  }

  const label = table.label;
  after(() =>
    sendPush(
      { audience: "staff", roles: ["waiter", "admin"] },
      { title: kind === "bill" ? `🧾 ${label} wants the bill` : `🔔 ${label} is calling a waiter`, body: "Tap to open the floor screen", url: "/staff/tables", tag: `req-${table!.id}-${kind}` },
    ),
  );
  return NextResponse.json({ ok: true });
}
