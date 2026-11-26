import "server-only";
import { connection } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isDbConfigured } from "@/lib/menu-data";
import { DEMO_ITEMS } from "@/lib/demo-menu";

export const TIMEZONE = process.env.RESTAURANT_TIMEZONE || "Asia/Karachi";
const DAY_MS = 86_400_000;

// ---------- Raw rows ----------
export interface OrderRow {
  id: string;
  order_number: number;
  created_at: string;
  status: string;
  payment_method: "cash" | "online";
  total: number;
  table_label: string;
  items: { menu_item_id: string | null; name: string; unit_price: number; quantity: number }[];
  // from upgrade_v2.sql (null before it is run)
  order_type: "dine_in" | "takeaway" | "delivery";
  confirmed_at: string | null;
  preparing_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  served_by: string | null;
}

export interface ReviewRow {
  id: string;
  order_id: string;
  order_number: number;
  table_label: string;
  rating: number;
  comment: string;
  created_at: string;
  items: { menu_item_id: string | null; name: string; rating: number }[];
}

export interface OwnerData {
  demo: boolean;
  reviewsReady: boolean; // false when supabase/reviews.sql has not been run yet
  orders: OrderRow[];
  reviews: ReviewRow[];
}

// ---------- Loading ----------
/** Loads `periods` × `days` of history ending now (2 periods = current + previous, for deltas). */
export async function loadPeriod(days: number, periods = 2): Promise<{ data: OwnerData; now: number }> {
  await connection(); // request-time data: never prerender
  const now = Date.now();
  return { data: await loadOwnerData(now - periods * days * DAY_MS), now };
}

/** Loads all orders + reviews created after `sinceMs`. Uses the service-role key (owner is not a Supabase user). */
export async function loadOwnerData(sinceMs: number): Promise<OwnerData> {
  if (!isDbConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return demoData(sinceMs);

  const db = createAdminClient();
  const since = new Date(sinceMs).toISOString();

  type DbOrder = Omit<OrderRow, "table_label" | "items" | "order_type" | "confirmed_at" | "preparing_at" | "ready_at" | "served_at" | "served_by"> &
    Partial<Pick<OrderRow, "order_type" | "confirmed_at" | "preparing_at" | "ready_at" | "served_at" | "served_by">> & {
    restaurant_tables: { label: string } | null;
    order_items: OrderRow["items"];
  };
  const BASE = "id, order_number, created_at, status, payment_method, total, restaurant_tables(label), order_items(menu_item_id, name, unit_price, quantity)";
  const V2 = ", order_type, confirmed_at, preparing_at, ready_at, served_at, served_by";
  const page = (cols: string) => (from: number, to: number) => db.from("orders").select(cols).gte("created_at", since).order("created_at").range(from, to);
  let orders: DbOrder[];
  try {
    orders = await fetchAll<DbOrder>(page(BASE + V2));
  } catch {
    orders = await fetchAll<DbOrder>(page(BASE)); // before upgrade_v2.sql
  }

  type DbReview = Omit<ReviewRow, "order_number" | "table_label" | "items"> & {
    orders: { order_number: number; restaurant_tables: { label: string } | null } | null;
    review_items: ReviewRow["items"];
  };
  let reviews: DbReview[] = [];
  let reviewsReady = true;
  try {
    reviews = await fetchAll<DbReview>((from, to) =>
      db
        .from("reviews")
        .select("id, order_id, rating, comment, created_at, orders(order_number, restaurant_tables(label)), review_items(menu_item_id, name, rating)")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .range(from, to),
    );
  } catch {
    reviewsReady = false;
  }

  return {
    demo: false,
    reviewsReady,
    orders: orders.map(({ restaurant_tables, order_items, ...o }) => ({
      ...o,
      order_type: o.order_type ?? "dine_in",
      confirmed_at: o.confirmed_at ?? null,
      preparing_at: o.preparing_at ?? null,
      ready_at: o.ready_at ?? null,
      served_at: o.served_at ?? null,
      served_by: o.served_by ?? null,
      table_label: restaurant_tables?.label ?? (o.order_type === "delivery" ? "Delivery" : o.order_type === "takeaway" ? "Takeaway" : "No table"),
      items: order_items ?? [],
    })),
    reviews: reviews.map(({ orders: o, review_items, ...r }) => ({
      ...r,
      order_number: o?.order_number ?? 0,
      table_label: o?.restaurant_tables?.label ?? "",
      items: review_items ?? [],
    })),
  };
}

/** Supabase returns at most 1000 rows per request — page through everything. */
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const size = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < size || out.length >= 100_000) return out;
  }
}

// ---------- Time helpers (restaurant time zone) ----------
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const hourFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", hourCycle: "h23" });
const labelFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, day: "numeric", month: "short" });
const weekdayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, weekday: "short" });

export const dayKey = (ms: number) => dayFmt.format(ms); // "2026-11-18"
const hourOf = (ms: number) => Number(hourFmt.format(ms)) % 24;

// ---------- Aggregation ----------
const COUNTED = new Set(["confirmed", "preparing", "ready", "served"]); // pending = awaiting online payment

export interface Kpi {
  value: number;
  previous: number;
}

export interface DishStat {
  key: string;
  name: string;
  quantity: number;
  revenue: number;
  avgRating: number | null;
  ratings: number;
}

export interface Analytics {
  days: number;
  revenue: Kpi;
  orders: Kpi;
  avgOrder: Kpi;
  avgRating: Kpi;
  reviewCount: number;
  cancelRate: number;
  daily: { key: string; label: string; revenue: number; orders: number }[];
  hourly: { hour: number; orders: number }[];
  weekday: { label: string; revenue: number }[];
  dishes: DishStat[];
  tables: { label: string; orders: number; revenue: number }[];
  payment: { cash: number; online: number };
  ratingDist: number[]; // index 0 = 1 star … 4 = 5 stars
  orderTypes: { dine_in: number; takeaway: number; delivery: number }; // revenue
  kitchen: {
    timed: number; // orders with timestamps
    avgQueueMin: number | null; // confirmed → started cooking
    avgPrepMin: number | null; // started → ready
    avgTotalMin: number | null; // confirmed → ready
    avgServeMin: number | null; // ready → served
    lateRate: number; // share of orders slower than lateAfterMin
    lateAfterMin: number;
    slowDishes: { name: string; avgPrepMin: number; orders: number }[];
  };
}

const mins = (a: string | null, b: string | null) => (a && b ? (new Date(b).getTime() - new Date(a).getTime()) / 60_000 : null);
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export function analyze(data: OwnerData, days: number, nowMs: number, lateAfterMin = 20): Analytics {
  const start = nowMs - days * DAY_MS;
  const prevStart = start - days * DAY_MS;
  const t = (iso: string) => new Date(iso).getTime();

  const inCur = data.orders.filter((o) => t(o.created_at) >= start);
  const inPrev = data.orders.filter((o) => t(o.created_at) >= prevStart && t(o.created_at) < start);
  const cur = inCur.filter((o) => COUNTED.has(o.status));
  const prev = inPrev.filter((o) => COUNTED.has(o.status));
  const sum = (os: OrderRow[]) => os.reduce((s, o) => s + o.total, 0);

  const revCur = sum(cur);
  const revPrev = sum(prev);
  const curReviews = data.reviews.filter((r) => t(r.created_at) >= start);
  const prevReviews = data.reviews.filter((r) => t(r.created_at) >= prevStart && t(r.created_at) < start);
  const avg = (rs: ReviewRow[]) => (rs.length ? rs.reduce((s, r) => s + r.rating, 0) / rs.length : 0);

  // Daily series with empty days filled in
  const daily = new Map<string, { key: string; label: string; revenue: number; orders: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const ms = nowMs - i * DAY_MS;
    const key = dayKey(ms);
    if (!daily.has(key)) daily.set(key, { key, label: labelFmt.format(ms), revenue: 0, orders: 0 });
  }
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0 }));
  const weekdayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const weekday = weekdayNames.map((label) => ({ label, revenue: 0 }));
  const dishes = new Map<string, DishStat>();
  const tables = new Map<string, { label: string; orders: number; revenue: number }>();
  const payment = { cash: 0, online: 0 };

  for (const o of cur) {
    const ms = t(o.created_at);
    const d = daily.get(dayKey(ms));
    if (d) {
      d.revenue += o.total;
      d.orders += 1;
    }
    hourly[hourOf(ms)].orders += 1;
    const wd = weekday.find((w) => w.label === weekdayFmt.format(ms));
    if (wd) wd.revenue += o.total;
    payment[o.payment_method] += o.total;

    if (o.order_type === "dine_in") {
      const tb = tables.get(o.table_label) ?? { label: o.table_label, orders: 0, revenue: 0 };
      tb.orders += 1;
      tb.revenue += o.total;
      tables.set(o.table_label, tb);
    }

    for (const it of o.items) {
      const key = it.menu_item_id ?? `name:${it.name}`;
      const ds = dishes.get(key) ?? { key, name: it.name, quantity: 0, revenue: 0, avgRating: null, ratings: 0 };
      ds.quantity += it.quantity;
      ds.revenue += it.unit_price * it.quantity;
      dishes.set(key, ds);
    }
  }

  // Dish ratings
  const ratingSums = new Map<string, { sum: number; n: number; name: string }>();
  for (const r of curReviews) {
    for (const it of r.items) {
      const key = it.menu_item_id ?? `name:${it.name}`;
      const rs = ratingSums.get(key) ?? { sum: 0, n: 0, name: it.name };
      rs.sum += it.rating;
      rs.n += 1;
      ratingSums.set(key, rs);
    }
  }
  for (const [key, rs] of ratingSums) {
    const ds = dishes.get(key) ?? { key, name: rs.name, quantity: 0, revenue: 0, avgRating: null, ratings: 0 };
    ds.avgRating = rs.sum / rs.n;
    ds.ratings = rs.n;
    dishes.set(key, ds);
  }

  // Kitchen timing (needs the status timestamps from upgrade_v2.sql)
  const queue: number[] = [];
  const prep: number[] = [];
  const total: number[] = [];
  const serve: number[] = [];
  const dishPrep = new Map<string, { name: string; xs: number[] }>();
  const orderTypes = { dine_in: 0, takeaway: 0, delivery: 0 };
  for (const o of cur) {
    orderTypes[o.order_type] += o.total;
    const q = mins(o.confirmed_at, o.preparing_at);
    const p = mins(o.preparing_at, o.ready_at);
    const t = mins(o.confirmed_at, o.ready_at);
    const s = mins(o.ready_at, o.served_at);
    if (q !== null && q >= 0 && q < 180) queue.push(q);
    if (s !== null && s >= 0 && s < 180) serve.push(s);
    if (t !== null && t > 0 && t < 240) total.push(t);
    if (p !== null && p > 0 && p < 180) {
      prep.push(p);
      for (const it of o.items) {
        const key = it.menu_item_id ?? it.name;
        const d = dishPrep.get(key) ?? { name: it.name, xs: [] };
        d.xs.push(p);
        dishPrep.set(key, d);
      }
    }
  }
  const kitchen = {
    timed: total.length,
    avgQueueMin: mean(queue),
    avgPrepMin: mean(prep),
    avgTotalMin: mean(total),
    avgServeMin: mean(serve),
    lateRate: total.length ? total.filter((t) => t > lateAfterMin).length / total.length : 0,
    lateAfterMin,
    slowDishes: [...dishPrep.values()]
      .filter((d) => d.xs.length >= 3)
      .map((d) => ({ name: d.name, avgPrepMin: mean(d.xs)!, orders: d.xs.length }))
      .sort((a, b) => b.avgPrepMin - a.avgPrepMin)
      .slice(0, 5),
  };

  const ratingDist = [0, 0, 0, 0, 0];
  for (const r of curReviews) ratingDist[r.rating - 1] += 1;

  return {
    days,
    revenue: { value: revCur, previous: revPrev },
    orders: { value: cur.length, previous: prev.length },
    avgOrder: { value: cur.length ? revCur / cur.length : 0, previous: prev.length ? revPrev / prev.length : 0 },
    avgRating: { value: avg(curReviews), previous: avg(prevReviews) },
    reviewCount: curReviews.length,
    cancelRate: inCur.length ? inCur.filter((o) => o.status === "cancelled").length / inCur.length : 0,
    daily: [...daily.values()],
    hourly,
    weekday,
    dishes: [...dishes.values()].sort((a, b) => b.revenue - a.revenue),
    tables: [...tables.values()].sort((a, b) => b.revenue - a.revenue),
    payment,
    ratingDist,
    orderTypes,
    kitchen,
  };
}

// ---------- Demo data (only when Supabase is not configured) ----------
const COMMENTS: [number, string][] = [
  [5, "Biryani was perfect, will come back!"],
  [5, "Loved the 3D menu, ordering was super easy."],
  [5, "Nihari was rich and soft, best in town."],
  [4, "Great food, a bit slow on a busy night."],
  [4, "Karahi was tasty but quite spicy."],
  [4, "Nice cakes. Lime soda could be colder."],
  [3, "Food okay, waited 30 minutes."],
  [3, "Kebabs were a little dry today."],
  [2, "Order came cold, staff fixed it though."],
  [5, ""],
  [4, ""],
];

function demoData(sinceMs: number): OwnerData {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];
  const hourWeights = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 4, 6, 5, 2, 2, 3, 4, 6, 8, 7, 4, 1];
  const weighted = () => {
    let x = rnd() * hourWeights.reduce((a, b) => a + b, 0);
    for (let h = 0; h < 24; h++) if ((x -= hourWeights[h]) < 0) return h;
    return 20;
  };
  // Popular items show up more often
  const popular = DEMO_ITEMS.flatMap((m, i) => Array(i < 7 ? 3 : 1).fill(m) as typeof DEMO_ITEMS);

  const orders: OrderRow[] = [];
  const reviews: ReviewRow[] = [];
  const now = Date.now();
  const dayStart = (ms: number) => ms - (ms % DAY_MS);
  let n = 1000;
  for (let d = dayStart(sinceMs); d <= now; d += DAY_MS) {
    const weekend = [5, 6].includes(new Date(d).getUTCDay());
    const growth = 1 + (d - sinceMs) / (now - sinceMs + 1) * 0.3;
    const count = Math.round((14 + rnd() * 12) * (weekend ? 1.5 : 1) * growth);
    for (let i = 0; i < count; i++) {
      // hour in Karachi time (UTC+5)
      const ms = d + (weighted() - 5) * 3_600_000 + Math.floor(rnd() * 3_600_000);
      if (ms > now) continue;
      const lines = new Map<string, OrderRow["items"][number]>();
      const k = 1 + Math.floor(rnd() * 4);
      for (let j = 0; j < k; j++) {
        const m = pick(popular);
        const l = lines.get(m.id) ?? { menu_item_id: m.id, name: m.name, unit_price: m.price, quantity: 0 };
        l.quantity += 1 + (rnd() < 0.2 ? 1 : 0);
        lines.set(m.id, l);
      }
      const items = [...lines.values()];
      const roll = rnd();
      const status = ms > now - 40 * 60_000 ? pick(["confirmed", "preparing", "ready"]) : roll < 0.04 ? "cancelled" : "served";
      const queueMin = 0.5 + rnd() * 3 + (hourWeights[Math.floor(((ms / 3_600_000) + 5) % 24)] ?? 0) * 0.4;
      const prepMin = Math.max(...items.map((it) => (/Biryani|Nihari|Karahi/.test(it.name) ? 11 : /Kebab|Tikka/.test(it.name) ? 9 : 4))) + rnd() * 6;
      const at = (m: number) => new Date(Math.min(now, ms + m * 60_000)).toISOString();
      const typeRoll = rnd();
      const order: OrderRow = {
        order_type: typeRoll < 0.7 ? "dine_in" : typeRoll < 0.88 ? "takeaway" : "delivery",
        confirmed_at: status === "cancelled" ? null : at(0),
        preparing_at: status === "preparing" || status === "ready" || status === "served" ? at(queueMin) : null,
        ready_at: status === "ready" || status === "served" ? at(queueMin + prepMin) : null,
        served_at: status === "served" ? at(queueMin + prepMin + 1 + rnd() * 6) : null,
        served_by: null,
        id: `demo-${n}`,
        order_number: n++,
        created_at: new Date(ms).toISOString(),
        status,
        payment_method: rnd() < 0.35 ? "online" : "cash",
        total: items.reduce((s, it) => s + it.unit_price * it.quantity, 0),
        table_label: `Table ${1 + Math.floor(rnd() * 5)}`,
        items,
      };
      if (order.order_type !== "dine_in") order.table_label = order.order_type === "delivery" ? "Delivery" : "Takeaway";
      orders.push(order);
      if (status === "served" && rnd() < 0.3) {
        const [rating, comment] = pick(COMMENTS);
        reviews.push({
          id: `rev-${order.id}`,
          order_id: order.id,
          order_number: order.order_number,
          table_label: order.table_label,
          rating,
          comment,
          created_at: new Date(Math.min(now, ms + 50 * 60_000)).toISOString(),
          items: items.map((it) => ({
            menu_item_id: it.menu_item_id,
            name: it.name,
            // Karahi and kebabs get mixed feedback in the demo, so "needs attention" has something to show
            rating: Math.max(1, Math.min(5, rating + (/Karahi|Seekh/.test(it.name) ? -1 : 0) + (rnd() < 0.2 ? -1 : 0))),
          })),
        });
      }
    }
  }
  reviews.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { demo: true, reviewsReady: true, orders, reviews };
}
