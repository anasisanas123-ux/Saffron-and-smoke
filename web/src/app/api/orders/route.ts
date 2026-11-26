import { after, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSafepayPayment, safepayCheckoutUrl, safepayConfigured } from "@/lib/safepay";
import { siteUrl } from "@/lib/format";
import { isDbConfigured } from "@/lib/menu-data";
import { DEMO_ITEMS } from "@/lib/demo-menu";
import { getSettings, orderingOptions } from "@/lib/settings";
import { sendPush } from "@/lib/push";
import { pkr } from "@/lib/format";

const OrderSchema = z.object({
  // dine-in orders carry the table QR token; takeaway / delivery orders carry customer details
  tableToken: z.string().min(1).max(64).nullish(),
  orderType: z.enum(["dine_in", "takeaway", "delivery"]).default("dine_in"),
  customer: z
    .object({
      name: z.string().trim().min(2).max(80),
      phone: z.string().trim().regex(/^\+?[0-9][0-9 -]{6,18}$/, "Please enter a valid phone number"),
      address: z.string().trim().max(300).default(""),
    })
    .nullish(),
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
  const { tableToken, note, items, orderType, customer } = parsed.data;
  if (orderType === "dine_in" && !tableToken) {
    return NextResponse.json({ error: "Please scan the QR code on your table, or choose takeaway / delivery." }, { status: 400 });
  }
  if (orderType !== "dine_in" && !customer) return NextResponse.json({ error: "Please enter your name and phone number." }, { status: 400 });
  if (orderType === "delivery" && (customer?.address.length ?? 0) < 8) {
    return NextResponse.json({ error: "Please enter your full delivery address." }, { status: 400 });
  }
  const settings = await getSettings();
  const options = orderingOptions(settings, !isDbConfigured());
  if ((orderType === "takeaway" && !options.takeaway) || (orderType === "delivery" && !options.delivery)) {
    return NextResponse.json({ error: `Sorry, we are not taking ${orderType} orders right now.` }, { status: 409 });
  }
  // Online payment is switched off until the gateway is set up (NEXT_PUBLIC_ONLINE_PAYMENTS=true)
  const paymentMethod = process.env.NEXT_PUBLIC_ONLINE_PAYMENTS === "true" ? parsed.data.paymentMethod : "cash";

  if (!isDbConfigured()) {
    // Demo mode: no database yet — pretend the order went through so the flow can be tried end to end.
    const byId = new Map(DEMO_ITEMS.map((m) => [m.id, m]));
    if (items.some((i) => !byId.get(i.itemId))) return NextResponse.json({ error: "Unknown item" }, { status: 400 });
    const food = items.reduce((s, i) => s + byId.get(i.itemId)!.price * i.quantity, 0);
    const total = food + (orderType === "delivery" ? options.deliveryFee : 0);
    return NextResponse.json({ demo: true, orderNumber: 100 + Math.floor(Math.random() * 900), total });
  }

  const db = createAdminClient();

  let table: { id: string; label: string } | null = null;
  if (orderType === "dine_in") {
    const { data } = await db.from("restaurant_tables").select("id, label").eq("qr_token", tableToken!).maybeSingle();
    if (!data) return NextResponse.json({ error: "Unknown table. Please scan the QR code on your table again." }, { status: 400 });
    table = data;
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
  if (orderType === "delivery" && subtotal < options.deliveryMin) {
    return NextResponse.json({ error: `Minimum order for delivery is ${pkr(options.deliveryMin)}.` }, { status: 400 });
  }
  const deliveryFee = orderType === "delivery" ? options.deliveryFee : 0;
  const total = subtotal + Math.round((subtotal * TAX_PERCENT) / 100) + deliveryFee;

  if (paymentMethod === "online" && !safepayConfigured()) {
    return NextResponse.json({ error: "Online payment is not set up yet — please choose cash." }, { status: 503 });
  }

  const { data: order, error: orderErr } = await db
    .from("orders")
    .insert({
      table_id: table?.id ?? null,
      // extra columns only for off-table orders, so dine-in keeps working before upgrade_v2.sql
      ...(orderType !== "dine_in"
        ? {
            order_type: orderType,
            customer_name: customer!.name,
            customer_phone: customer!.phone,
            delivery_address: orderType === "delivery" ? customer!.address : "",
            delivery_fee: deliveryFee,
          }
        : {}),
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
    const where = table?.label ?? (orderType === "delivery" ? "🛵 Delivery" : "🥡 Takeaway");
    const count = items.reduce((s, i) => s + i.quantity, 0);
    after(() =>
      sendPush(
        { audience: "staff", roles: ["kitchen", "admin"] },
        { title: `New order · ${where}`, body: `${count} item${count > 1 ? "s" : ""} · ${pkr(total)}`, url: "/staff/kitchen", tag: "new-order" },
      ),
    );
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
