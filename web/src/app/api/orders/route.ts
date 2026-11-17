import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSafepayPayment, safepayCheckoutUrl, safepayConfigured } from "@/lib/safepay";
import { siteUrl } from "@/lib/format";
import { isDbConfigured } from "@/lib/menu-data";
import { DEMO_ITEMS } from "@/lib/demo-menu";

const OrderSchema = z.object({
  tableToken: z.string().min(1).max(64),
  paymentMethod: z.enum(["online", "cash"]).default("cash"),
  note: z.string().max(500).default(""),
  items: z
    .array(
      z.object({
        itemId: z.string().min(1).max(64),
        quantity: z.number().int().min(1).max(50),
        note: z.string().max(200).default(""),
      }),
    )
    .min(1)
    .max(50),
});

const TAX_PERCENT = Number(process.env.TAX_PERCENT ?? 0);

export async function POST(req: Request) {
  const parsed = OrderSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid order" }, { status: 400 });
  }
  const { tableToken, note, items } = parsed.data;
  // Online payment is switched off until the gateway is set up (NEXT_PUBLIC_ONLINE_PAYMENTS=true)
  const paymentMethod = process.env.NEXT_PUBLIC_ONLINE_PAYMENTS === "true" ? parsed.data.paymentMethod : "cash";

  if (!isDbConfigured()) {
    // Demo mode: no database yet — pretend the order went through so the flow can be tried end to end.
    const byId = new Map(DEMO_ITEMS.map((m) => [m.id, m]));
    if (items.some((i) => !byId.get(i.itemId))) return NextResponse.json({ error: "Unknown item" }, { status: 400 });
    const total = items.reduce((s, i) => s + byId.get(i.itemId)!.price * i.quantity, 0);
    return NextResponse.json({ demo: true, orderNumber: 100 + Math.floor(Math.random() * 900), total });
  }

  const db = createAdminClient();

  const { data: table } = await db.from("restaurant_tables").select("id, label").eq("qr_token", tableToken).maybeSingle();
  if (!table) {
    return NextResponse.json({ error: "Unknown table. Please scan the QR code on your table again." }, { status: 400 });
  }

  // Prices always come from the database, never from the browser.
  const ids = [...new Set(items.map((i) => i.itemId))];
  if (ids.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) {
    return NextResponse.json({ error: "Your cart has items from an old menu — please clear it and add them again." }, { status: 400 });
  }
  const { data: menuItems, error: menuErr } = await db.from("menu_items").select("id, name, price, is_available").in("id", ids);
  if (menuErr) return NextResponse.json({ error: "Could not load menu" }, { status: 500 });

  const byId = new Map(menuItems!.map((m) => [m.id, m]));
  const unavailable = items.filter((i) => !byId.get(i.itemId)?.is_available);
  if (unavailable.length) {
    const names = unavailable.map((i) => byId.get(i.itemId)?.name ?? "an item").join(", ");
    return NextResponse.json({ error: `Sorry, not available right now: ${names}` }, { status: 409 });
  }

  const subtotal = items.reduce((sum, i) => sum + byId.get(i.itemId)!.price * i.quantity, 0);
  const total = subtotal + Math.round((subtotal * TAX_PERCENT) / 100);

  if (paymentMethod === "online" && !safepayConfigured()) {
    return NextResponse.json({ error: "Online payment is not set up yet — please choose cash." }, { status: 503 });
  }

  const { data: order, error: orderErr } = await db
    .from("orders")
    .insert({
      table_id: table.id,
      payment_method: paymentMethod,
      // cash orders go straight to the kitchen; online orders wait for payment
      status: paymentMethod === "cash" ? "confirmed" : "pending",
      subtotal,
      total,
      customer_note: note,
    })
    .select("id, view_key")
    .single();
  if (orderErr || !order) return NextResponse.json({ error: "Could not create order" }, { status: 500 });

  const { error: itemsErr } = await db.from("order_items").insert(
    items.map((i) => ({
      order_id: order.id,
      menu_item_id: i.itemId,
      name: byId.get(i.itemId)!.name,
      unit_price: byId.get(i.itemId)!.price,
      quantity: i.quantity,
      note: i.note,
    })),
  );
  if (itemsErr) {
    await db.from("orders").delete().eq("id", order.id);
    return NextResponse.json({ error: "Could not create order" }, { status: 500 });
  }

  const orderUrl = `${siteUrl()}/order/${order.id}?key=${order.view_key}`;

  if (paymentMethod === "cash") {
    return NextResponse.json({ orderUrl });
  }

  try {
    const token = await createSafepayPayment(total);
    await db.from("orders").update({ safepay_tracker: token }).eq("id", order.id);
    const checkoutUrl = safepayCheckoutUrl({
      token,
      orderId: order.id,
      redirectUrl: `${siteUrl()}/api/payments/safepay/return`,
      cancelUrl: `${orderUrl}&payment=cancelled`,
    });
    return NextResponse.json({ checkoutUrl, orderUrl });
  } catch (e) {
    console.error(e);
    await db.from("orders").update({ status: "cancelled", payment_status: "failed" }).eq("id", order.id);
    return NextResponse.json({ error: "Payment gateway error — please try again or pay cash." }, { status: 502 });
  }
}
