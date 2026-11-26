import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { pkr } from "@/lib/format";
import { requireOwner } from "@/lib/owner-auth";
import { analyze, loadPeriod } from "@/lib/owner-analytics";
import { getSettings } from "@/lib/settings";
import { ColumnChart, SERIES_1, SERIES_2 } from "./charts";
import { Card, DemoBanner, parseDays, RangePicker, ReviewsSetupBanner, Stars, StatTile } from "./ui";

export const metadata: Metadata = { title: "Owner · Analytics" };

type SP = Promise<{ days?: string }>;

export default function AnalyticsPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Analytics searchParams={searchParams} />
    </Suspense>
  );
}

const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

async function Analytics({ searchParams }: { searchParams: SP }) {
  await requireOwner();
  const days = parseDays((await searchParams).days);

  const [{ data, now }, settings] = await Promise.all([loadPeriod(days, 2), getSettings()]);
  const a = analyze(data, days, now, settings.late_after_minutes);
  const k = a.kitchen;
  const typeTotal = a.orderTypes.dine_in + a.orderTypes.takeaway + a.orderTypes.delivery;
  const min = (v: number | null) => (v === null ? "–" : `${v.toFixed(0)} min`);

  const payTotal = a.payment.cash + a.payment.online;
  const ratedDishes = a.dishes.filter((d) => d.ratings >= 3);
  const needsAttention = [...ratedDishes].sort((x, y) => (x.avgRating ?? 0) - (y.avgRating ?? 0)).filter((d) => (d.avgRating ?? 5) < 4).slice(0, 5);
  const peakHour = a.hourly.reduce((best, h) => (h.orders > best.orders ? h : best), a.hourly[0]);
  const bestDay = a.weekday.reduce((best, d) => (d.revenue > best.revenue ? d : best), a.weekday[0]);
  const maxDishRev = Math.max(1, ...a.dishes.map((d) => d.revenue));
  const maxTableRev = Math.max(1, ...a.tables.map((t) => t.revenue));
  const totalReviews = a.ratingDist.reduce((s, n) => s + n, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Analytics</h1>
          <p className="text-sm text-stone-500">Served and in-progress orders. Cancelled and unpaid online orders are left out.</p>
        </div>
        <RangePicker days={days} base="/owner" />
      </div>

      {data.demo && <DemoBanner />}
      {!data.reviewsReady && <ReviewsSetupBanner />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Revenue" kpi={a.revenue} format={pkr} days={days} />
        <StatTile label="Orders" kpi={a.orders} format={(v) => v.toLocaleString("en")} days={days} />
        <StatTile label="Average order" kpi={a.avgOrder} format={(v) => pkr(Math.round(v))} days={days} />
        <StatTile label="Average rating" kpi={a.avgRating} format={(v) => (v ? `${v.toFixed(2)} ★` : "–")} days={days} />
      </div>

      <Card title="Revenue per day" sub={`Last ${days} days · hover a bar for details`}>
        <ColumnChart
          title="Revenue per day"
          data={a.daily.map((d) => ({ label: d.label, value: d.revenue, tip: `${pkr(d.revenue)} · ${d.orders} orders` }))}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Busiest hours" sub={a.orders.value ? `Peak: ${hourLabel(peakHour.hour)} · orders placed per hour of day` : "Orders placed per hour of day"}>
          <ColumnChart
            title="Orders by hour of day"
            height={150}
            labelEvery={3}
            data={a.hourly.map((h) => ({ label: hourLabel(h.hour), value: h.orders, tip: `${h.orders} orders` }))}
          />
        </Card>
        <Card title="Revenue by weekday" sub={a.revenue.value ? `Best day: ${bestDay.label}` : undefined}>
          <ColumnChart
            title="Revenue by weekday"
            height={150}
            labelEvery={1}
            data={a.weekday.map((d) => ({ label: d.label, value: d.revenue, tip: pkr(d.revenue) }))}
          />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Top dishes" sub="By revenue" className="lg:col-span-2">
          {a.dishes.length === 0 ? (
            <p className="text-sm text-stone-500">No orders in this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-stone-500">
                  <tr>
                    <th className="pb-2 font-medium">Dish</th>
                    <th className="pb-2 text-right font-medium">Sold</th>
                    <th className="w-2/5 pb-2 pl-4 font-medium">Revenue</th>
                    <th className="pb-2 text-right font-medium">Rating</th>
                  </tr>
                </thead>
                <tbody>
                  {a.dishes.slice(0, 10).map((d) => (
                    <tr key={d.key} className="border-t border-stone-100">
                      <td className="py-2 pr-2 font-medium text-stone-800">{d.name}</td>
                      <td className="py-2 text-right tabular-nums text-stone-600">{d.quantity}</td>
                      <td className="py-2 pl-4">
                        <div className="flex items-center gap-2">
                          <div className="h-2 rounded-r-[4px]" style={{ width: `${(d.revenue / maxDishRev) * 70}%`, background: SERIES_1 }} />
                          <span className="whitespace-nowrap text-xs tabular-nums text-stone-700">{pkr(d.revenue)}</span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-2 text-right text-xs text-stone-600">
                        {d.avgRating ? (
                          <>
                            {d.avgRating.toFixed(1)} ★ <span className="text-stone-400">({d.ratings})</span>
                          </>
                        ) : (
                          <span className="text-stone-400">–</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card title="Customer rating" sub={`${totalReviews} reviews in this period`}>
            <div className="mb-3 flex items-baseline gap-2">
              <span className="text-3xl font-semibold tabular-nums">{a.avgRating.value ? a.avgRating.value.toFixed(1) : "–"}</span>
              <Stars value={a.avgRating.value} />
            </div>
            <ul className="space-y-1.5">
              {[5, 4, 3, 2, 1].map((s) => {
                const n = a.ratingDist[s - 1];
                return (
                  <li key={s} className="flex items-center gap-2 text-xs">
                    <span className="w-6 text-stone-600">{s}★</span>
                    <div className="h-2 flex-1 rounded-[4px] bg-stone-100">
                      <div className="h-2 rounded-[4px]" style={{ width: `${totalReviews ? (n / totalReviews) * 100 : 0}%`, background: SERIES_1 }} />
                    </div>
                    <span className="w-8 text-right tabular-nums text-stone-600">{n}</span>
                  </li>
                );
              })}
            </ul>
            <Link href={`/owner/reviews?days=${days}`} className="mt-3 inline-block text-sm font-medium text-amber-700 hover:underline">
              Read all reviews →
            </Link>
          </Card>

          <Card title="Needs attention" sub="Dishes rated under 4★ (3+ ratings)">
            {needsAttention.length === 0 ? (
              <p className="text-sm text-stone-500">✅ No low-rated dishes.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {needsAttention.map((d) => (
                  <li key={d.key} className="flex justify-between gap-2">
                    <span className="text-stone-800">⚠️ {d.name}</span>
                    <span className="whitespace-nowrap text-stone-600">
                      {d.avgRating!.toFixed(1)} ★ <span className="text-stone-400">({d.ratings})</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Payment mix" sub="Share of revenue">
          {payTotal === 0 ? (
            <p className="text-sm text-stone-500">No revenue in this period.</p>
          ) : (
            <>
              <div className="flex h-4 gap-[2px] overflow-hidden rounded-[4px]">
                {a.payment.cash > 0 && <div style={{ width: `${(a.payment.cash / payTotal) * 100}%`, background: SERIES_1 }} />}
                {a.payment.online > 0 && <div style={{ width: `${(a.payment.online / payTotal) * 100}%`, background: SERIES_2 }} />}
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <li className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-sm" style={{ background: SERIES_1 }} />
                  Cash at counter · {pkr(a.payment.cash)} ({Math.round((a.payment.cash / payTotal) * 100)}%)
                </li>
                <li className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-sm" style={{ background: SERIES_2 }} />
                  Online · {pkr(a.payment.online)} ({Math.round((a.payment.online / payTotal) * 100)}%)
                </li>
              </ul>
            </>
          )}
          <p className="mt-3 text-xs text-stone-500">Cancelled orders: {(a.cancelRate * 100).toFixed(1)}% of all orders placed.</p>
        </Card>

        <Card title="Kitchen speed" sub={`Orders slower than ${k.lateAfterMin} min count as late (change in Settings)`}>
          {k.timed === 0 ? (
            <p className="text-sm text-stone-500">No timing data yet. Run <code>supabase/upgrade_v2.sql</code>; times are recorded from then on.</p>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ["Waiting to start", min(k.avgQueueMin)],
                  ["Cooking", min(k.avgPrepMin)],
                  ["Order → ready", min(k.avgTotalMin)],
                  ["Ready → served", min(k.avgServeMin)],
                ].map(([label, v]) => (
                  <div key={label} className="rounded-xl bg-stone-50 p-3">
                    <dt className="text-xs text-stone-500">{label}</dt>
                    <dd className="text-lg font-semibold tabular-nums text-stone-900">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className={`mt-3 text-sm ${k.lateRate > 0.15 ? "text-red-700" : "text-stone-600"}`}>
                {k.lateRate > 0.15 ? "⚠️ " : "✅ "}
                {(k.lateRate * 100).toFixed(0)}% of {k.timed} orders were late.
              </p>
              {k.slowDishes.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-medium text-stone-500">Slowest dishes to cook</p>
                  <ul className="mt-1 space-y-1 text-sm">
                    {k.slowDishes.map((d) => (
                      <li key={d.name} className="flex justify-between">
                        <span className="text-stone-800">{d.name}</span>
                        <span className="tabular-nums text-stone-600">{d.avgPrepMin.toFixed(0)} min</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </Card>

        <Card title="Dine-in, takeaway & delivery" sub="Share of revenue">
          {typeTotal === 0 ? (
            <p className="text-sm text-stone-500">No revenue in this period.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {([
                ["🍽️ Dine-in", a.orderTypes.dine_in],
                ["🥡 Takeaway", a.orderTypes.takeaway],
                ["🛵 Delivery", a.orderTypes.delivery],
              ] as const).map(([label, v]) => (
                <li key={label} className="flex items-center gap-3">
                  <span className="w-24 shrink-0 text-stone-800">{label}</span>
                  <div className="flex flex-1 items-center gap-2">
                    <div className="h-2 rounded-r-[4px]" style={{ width: `${(v / typeTotal) * 70}%`, background: SERIES_1 }} />
                    <span className="whitespace-nowrap text-xs tabular-nums text-stone-700">
                      {pkr(v)} · {Math.round((v / typeTotal) * 100)}%
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Tables" sub="Revenue per table">
          {a.tables.length === 0 ? (
            <p className="text-sm text-stone-500">No orders in this period.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {a.tables.map((t) => (
                <li key={t.label} className="flex items-center gap-3">
                  <span className="w-20 shrink-0 truncate text-stone-800">{t.label}</span>
                  <div className="flex flex-1 items-center gap-2">
                    <div className="h-2 rounded-r-[4px]" style={{ width: `${(t.revenue / maxTableRev) * 70}%`, background: SERIES_1 }} />
                    <span className="whitespace-nowrap text-xs tabular-nums text-stone-700">
                      {pkr(t.revenue)} · {t.orders} orders
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
