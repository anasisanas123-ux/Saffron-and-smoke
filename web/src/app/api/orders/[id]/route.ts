import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estimateReady } from "@/lib/eta";

const BASE =
  "id, order_number, status, payment_method, payment_status, subtotal, total, customer_note, created_at, view_key, order_items(menu_item_id, name, unit_price, quantity, note), restaurant_tables(label)";
// columns added by supabase/upgrade_v2.sql
const V2 = ", order_type, delivery_fee, confirmed_at, preparing_at, table_id";

// Customer-facing order status. Requires the secret view key from the order link.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const key = new URL(req.url).searchParams.get("key");
  if (!key || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const db = createAdminClient();
  let res = await db.from("orders").select(BASE + V2).eq("id", id).maybeSingle();
  if (res.error) res = await db.from("orders").select(BASE).eq("id", id).maybeSingle(); // before the upgrade
  const order = res.data as unknown as Record<string, unknown> & {
    status: string;
    created_at: string;
    view_key: string;
    table_id?: string | null;
    confirmed_at?: string | null;
    preparing_at?: string | null;
    order_items: { menu_item_id: string | null }[];
  } | null;

  if (!order || order.view_key !== key) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { view_key: _omit, table_id, ...safe } = order;
  void _omit;

  // reviewed: true/false, or null when the reviews table doesn't exist yet (form stays hidden)
  let reviewed: boolean | null = null;
  if (order.status === "served") {
    const { data: review, error } = await db.from("reviews").select("id").eq("order_id", id).maybeSingle();
    reviewed = error ? null : !!review;
  }

  const eta = await estimateReady(db, {
    id,
    status: order.status,
    created_at: order.created_at,
    confirmed_at: order.confirmed_at,
    preparing_at: order.preparing_at,
    items: order.order_items.map((i) => i.menu_item_id),
  });

  // open waiter call / bill request for this table, so the buttons show "on the way"
  let requests: string[] = [];
  if (table_id) {
    const { data } = await db.from("table_requests").select("kind").eq("table_id", table_id).eq("status", "open");
    requests = (data ?? []).map((r) => r.kind);
  }

  return NextResponse.json(
    { ...safe, order_type: safe.order_type ?? "dine_in", delivery_fee: safe.delivery_fee ?? 0, has_table: !!table_id, reviewed, eta, requests },
    { headers: { "Cache-Control": "no-store" } },
  );
}
