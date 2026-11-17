import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Customer-facing order status. Requires the secret view key from the order link.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const key = new URL(req.url).searchParams.get("key");
  if (!key || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const db = createAdminClient();
  const { data: order } = await db
    .from("orders")
    .select(
      "id, order_number, status, payment_method, payment_status, subtotal, total, customer_note, created_at, view_key, order_items(name, unit_price, quantity, note), restaurant_tables(label)",
    )
    .eq("id", id)
    .maybeSingle();

  if (!order || order.view_key !== key) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { view_key: _omit, ...safe } = order;
  void _omit;
  return NextResponse.json(safe, { headers: { "Cache-Control": "no-store" } });
}
