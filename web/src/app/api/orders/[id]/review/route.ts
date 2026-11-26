import { after, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSettings } from "@/lib/settings";
import { escapeHtml, notifyOwner } from "@/lib/notify";
import { sendPush } from "@/lib/push";
import { siteUrl } from "@/lib/format";

const ReviewSchema = z.object({
  key: z.string().min(1).max(64),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).default(""),
  items: z
    .array(z.object({ menuItemId: z.string().regex(/^[0-9a-f-]{36}$/i), rating: z.number().int().min(1).max(5) }))
    .max(50)
    .default([]),
});

// Customer leaves one review per served order. Requires the secret view key from the order link.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const parsed = ReviewSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid review" }, { status: 400 });
  const { key, rating, comment, items } = parsed.data;

  const db = createAdminClient();
  const { data: order } = await db
    .from("orders")
    .select("id, order_number, status, view_key, table_id, order_items(menu_item_id, name), restaurant_tables(label)")
    .eq("id", id)
    .maybeSingle();
  if (!order || order.view_key !== key) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (order.status !== "served") return NextResponse.json({ error: "You can review your meal once it has been served." }, { status: 409 });

  const { data: review, error } = await db.from("reviews").insert({ order_id: id, rating, comment }).select("id").single();
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: "You already reviewed this order — thank you!" }, { status: 409 });
    console.error(error);
    return NextResponse.json({ error: "Could not save your review" }, { status: 500 });
  }

  // Only dishes that were actually in this order can be rated; name is snapshotted from the order.
  const names = new Map((order.order_items ?? []).filter((i) => i.menu_item_id).map((i) => [i.menu_item_id as string, i.name]));
  const seen = new Set<string>();
  const rows = items
    .filter((i) => names.has(i.menuItemId) && !seen.has(i.menuItemId) && seen.add(i.menuItemId))
    .map((i) => ({ review_id: review.id, menu_item_id: i.menuItemId, name: names.get(i.menuItemId)!, rating: i.rating }));
  if (rows.length) {
    const { error: itemsErr } = await db.from("review_items").insert(rows);
    if (itemsErr) console.error(itemsErr); // overall review is still saved
  }

  // Instant alert for a bad review, so staff can fix it while the customer is still there.
  after(async () => {
    const settings = await getSettings();
    if (rating > settings.bad_review_threshold) return;
    const where = (order.restaurant_tables as unknown as { label: string } | null)?.label ?? "Takeaway / delivery";
    const lowDishes = rows.filter((r) => r.rating <= settings.bad_review_threshold).map((r) => `${r.name} (${r.rating}★)`);
    const summary = `${rating}★ from ${where}, order #${order.order_number}${comment ? `: “${comment}”` : ""}`;
    if (order.table_id) {
      await db.from("table_requests").insert({ table_id: order.table_id, order_id: order.id, kind: "bad_review", message: `${rating}★${comment ? ` · ${comment.slice(0, 140)}` : ""}` });
    }
    await Promise.all([
      sendPush({ audience: "staff", roles: ["waiter", "admin"] }, { title: `⚠️ Unhappy guest · ${where}`, body: summary, url: "/staff/tables", tag: `review-${order.id}` }),
      notifyOwner({
        subject: `⚠️ ${rating}★ review · ${where}`,
        text: `${summary}${lowDishes.length ? `
Low-rated dishes: ${lowDishes.join(", ")}` : ""}

All reviews: ${siteUrl()}/owner/reviews`,
        html: `<p><b>${rating}★</b> from <b>${escapeHtml(where)}</b> (order #${order.order_number})</p>${comment ? `<blockquote>${escapeHtml(comment)}</blockquote>` : ""}${lowDishes.length ? `<p>Low-rated dishes: ${escapeHtml(lowDishes.join(", "))}</p>` : ""}<p><a href="${siteUrl()}/owner/reviews">Open food reviews</a></p>`,
        url: `${siteUrl()}/owner/reviews`,
      }),
    ]);
  });

  return NextResponse.json({ ok: true });
}
