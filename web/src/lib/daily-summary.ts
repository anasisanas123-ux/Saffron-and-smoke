import "server-only";
import { analyze, loadPeriod } from "@/lib/owner-analytics";
import { escapeHtml, notifyOwner, type NotifyResult } from "@/lib/notify";
import { pkr, RESTAURANT_NAME, siteUrl } from "@/lib/format";

const pct = (now: number, before: number) => {
  if (!before) return "";
  const p = ((now - before) / before) * 100;
  return ` (${p >= 0 ? "▲" : "▼"} ${Math.abs(p).toFixed(0)}% vs day before)`;
};

/** The owner's nightly email: last 24 hours of sales, dishes, kitchen speed and reviews. */
export async function sendDailySummary(): Promise<NotifyResult & { skipped?: string }> {
  const { data, now } = await loadPeriod(1, 2);
  const a = analyze(data, 1, now);
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: process.env.RESTAURANT_TIMEZONE || "Asia/Karachi" }).format(now);
  const top = a.dishes.slice(0, 5);
  const bad = data.reviews.filter((r) => new Date(r.created_at).getTime() >= now - 86_400_000 && r.rating <= 2);

  const lines = [
    `${RESTAURANT_NAME} — ${date}${data.demo ? " (DEMO DATA)" : ""}`,
    ``,
    `Revenue: ${pkr(a.revenue.value)}${pct(a.revenue.value, a.revenue.previous)}`,
    `Orders: ${a.orders.value}${pct(a.orders.value, a.orders.previous)}`,
    `Average order: ${pkr(Math.round(a.avgOrder.value))}`,
    `Cancelled: ${(a.cancelRate * 100).toFixed(1)}%`,
    a.kitchen.avgPrepMin !== null ? `Kitchen: avg ${a.kitchen.avgTotalMin?.toFixed(0)} min order→ready, ${(a.kitchen.lateRate * 100).toFixed(0)}% late` : "",
    `Rating: ${a.avgRating.value ? `${a.avgRating.value.toFixed(1)}★ from ${a.reviewCount} reviews` : "no reviews"}`,
    ``,
    `Top dishes:`,
    ...top.map((d, i) => `${i + 1}. ${d.name} — ${d.quantity} sold, ${pkr(d.revenue)}`),
    ...(bad.length ? [``, `Bad reviews (${bad.length}):`, ...bad.map((r) => `• ${r.rating}★ ${r.table_label}: ${r.comment || "(no comment)"}`)] : []),
    ``,
    `Full dashboard: ${siteUrl()}/owner`,
  ].filter((l, i, arr) => l !== "" || arr[i - 1] !== "");

  const row = (k: string, v: string) => `<tr><td style="padding:4px 12px 4px 0;color:#57534e">${k}</td><td style="padding:4px 0;font-weight:600">${escapeHtml(v)}</td></tr>`;
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:560px">
      <h2 style="margin:0">${escapeHtml(RESTAURANT_NAME)} · daily summary</h2>
      <p style="color:#78716c;margin:4px 0 16px">${escapeHtml(date)}${data.demo ? " · demo data" : ""}</p>
      <table>
        ${row("Revenue", pkr(a.revenue.value) + pct(a.revenue.value, a.revenue.previous))}
        ${row("Orders", a.orders.value + pct(a.orders.value, a.orders.previous))}
        ${row("Average order", pkr(Math.round(a.avgOrder.value)))}
        ${row("Cancelled", `${(a.cancelRate * 100).toFixed(1)}%`)}
        ${a.kitchen.avgTotalMin !== null ? row("Kitchen speed", `${a.kitchen.avgTotalMin.toFixed(0)} min order→ready · ${(a.kitchen.lateRate * 100).toFixed(0)}% late`) : ""}
        ${row("Rating", a.avgRating.value ? `${a.avgRating.value.toFixed(1)}★ (${a.reviewCount} reviews)` : "no reviews")}
      </table>
      <h3>Top dishes</h3>
      <ol>${top.map((d) => `<li>${escapeHtml(d.name)} — ${d.quantity} sold, ${pkr(d.revenue)}</li>`).join("") || "<li>No orders</li>"}</ol>
      ${bad.length ? `<h3>⚠️ Bad reviews</h3><ul>${bad.map((r) => `<li>${r.rating}★ ${escapeHtml(r.table_label)}: ${escapeHtml(r.comment || "(no comment)")}</li>`).join("")}</ul>` : ""}
      <p><a href="${siteUrl()}/owner">Open the owner dashboard</a></p>
    </div>`;

  return notifyOwner({
    subject: `📊 ${RESTAURANT_NAME}: ${pkr(a.revenue.value)} from ${a.orders.value} orders`,
    text: lines.join("\n"),
    html,
    url: `${siteUrl()}/owner`,
  });
}
