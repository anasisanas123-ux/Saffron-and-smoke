import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireOwner } from "@/lib/owner-auth";
import { analyze, loadPeriod, TIMEZONE } from "@/lib/owner-analytics";
import { Card, DemoBanner, parseDays, ReviewsSetupBanner, Stars } from "../ui";

export const metadata: Metadata = { title: "Owner · Food reviews" };

type SP = Promise<{ days?: string; stars?: string; dish?: string }>;

export default function ReviewsPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <Reviews searchParams={searchParams} />
    </Suspense>
  );
}

const dateFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

async function Reviews({ searchParams }: { searchParams: SP }) {
  await requireOwner();
  const sp = await searchParams;
  const days = parseDays(sp.days);
  const stars = Number(sp.stars) >= 1 && Number(sp.stars) <= 5 ? Number(sp.stars) : null;
  const dish = sp.dish ?? null;


  const { data, now } = await loadPeriod(days, 1);
  const a = analyze(data, days, now);

  const rated = a.dishes.filter((d) => d.ratings > 0).sort((x, y) => (y.avgRating ?? 0) - (x.avgRating ?? 0));
  const dishName = dish ? rated.find((d) => d.key === dish)?.name : null;
  const list = data.reviews.filter(
    (r) => (stars === null || r.rating === stars) && (dish === null || r.items.some((it) => (it.menu_item_id ?? `name:${it.name}`) === dish)),
  );

  const href = (p: { days?: number; stars?: number | null; dish?: string | null }) => {
    const q = new URLSearchParams({ days: String(p.days ?? days) });
    const s = p.stars === undefined ? stars : p.stars;
    const d = p.dish === undefined ? dish : p.dish;
    if (s) q.set("stars", String(s));
    if (d) q.set("dish", d);
    return `/owner/reviews?${q}`;
  };
  const chip = (active: boolean) =>
    `rounded-lg px-3 py-1 text-sm font-medium ${active ? "bg-stone-900 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50"}`;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">Food reviews</h1>
        <p className="text-sm text-stone-500">Customers can rate their meal from the order page once it is served.</p>
      </div>

      {data.demo && <DemoBanner />}
      {!data.reviewsReady && <ReviewsSetupBanner />}

      {/* Filters: one row */}
      <div className="flex flex-wrap items-center gap-2">
        {[7, 30, 90].map((d) => (
          <Link key={d} href={href({ days: d })} className={chip(d === days)}>
            {d} days
          </Link>
        ))}
        <span className="mx-1 h-6 w-px bg-stone-300" />
        <Link href={href({ stars: null })} className={chip(stars === null)}>
          All ratings
        </Link>
        {[5, 4, 3, 2, 1].map((s) => (
          <Link key={s} href={href({ stars: s })} className={chip(stars === s)}>
            {s}★ <span className="opacity-70">({a.ratingDist[s - 1]})</span>
          </Link>
        ))}
        {dishName && (
          <Link href={href({ dish: null })} className={chip(true)}>
            {dishName} ✕
          </Link>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Dish ratings" sub="Tap a dish to see its reviews" className="lg:order-2">
          {rated.length === 0 ? (
            <p className="text-sm text-stone-500">No dish ratings yet.</p>
          ) : (
            <ul className="divide-y divide-stone-100 text-sm">
              {rated.map((d) => (
                <li key={d.key}>
                  <Link href={href({ dish: d.key === dish ? null : d.key })} className={`flex items-center justify-between gap-2 py-2 ${d.key === dish ? "font-semibold" : ""}`}>
                    <span className="truncate text-stone-800">{d.name}</span>
                    <span className="flex shrink-0 items-center gap-1.5 text-xs text-stone-600">
                      <Stars value={d.avgRating ?? 0} size="text-sm" />
                      <span className="tabular-nums">
                        {d.avgRating!.toFixed(1)} ({d.ratings})
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-3 lg:order-1 lg:col-span-2">
          <p className="text-sm text-stone-500">
            {list.length} review{list.length === 1 ? "" : "s"}
            {list.length > 200 && " · showing the latest 200"}
          </p>
          {list.length === 0 && <div className="rounded-2xl bg-white p-6 text-center text-stone-500 ring-1 ring-stone-200">No reviews match these filters.</div>}
          {list.slice(0, 200).map((r) => (
            <article key={r.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Stars value={r.rating} />
                  <span className="text-sm font-semibold text-stone-800">{r.rating}/5</span>
                </div>
                <span className="text-xs text-stone-500">
                  Order #{r.order_number}
                  {r.table_label && ` · ${r.table_label}`} · {dateFmt.format(new Date(r.created_at))}
                </span>
              </div>
              {r.comment ? (
                <p className="mt-2 text-stone-800">“{r.comment}”</p>
              ) : (
                <p className="mt-2 text-sm italic text-stone-400">No comment</p>
              )}
              {r.items.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {r.items.map((it, i) => (
                    <li key={i} className={`rounded-full px-2.5 py-1 text-xs ring-1 ${it.rating <= 2 ? "bg-red-50 text-red-800 ring-red-200" : "bg-stone-50 text-stone-700 ring-stone-200"}`}>
                      {it.name} · {it.rating}★
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
