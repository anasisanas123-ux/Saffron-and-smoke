import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Wait-time estimate for a customer's order, learned from the kitchen's own history:
 *   time in queue (confirmed → preparing) + cooking time of the slowest dish (preparing → ready).
 * Stats are cached for a minute per server instance because every waiting customer polls.
 */

const DEFAULT_PREP_MIN = 12;
const DEFAULT_QUEUE_MIN = 3;
const MIN_PER_ORDER_AHEAD = 2;

interface Stats {
  at: number;
  queueMin: number;
  prepMin: number;
  dishPrepMin: Map<string, number>;
}
let cache: Stats | null = null;

const minutes = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 60_000;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
};

async function loadStats(db: SupabaseClient): Promise<Stats> {
  if (cache && Date.now() - cache.at < 60_000) return cache;
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const { data, error } = await db
    .from("orders")
    .select("confirmed_at, preparing_at, ready_at, order_items(menu_item_id)")
    .gte("created_at", since)
    .not("ready_at", "is", null)
    .order("created_at", { ascending: false })
    .limit(500);

  const stats: Stats = { at: Date.now(), queueMin: DEFAULT_QUEUE_MIN, prepMin: DEFAULT_PREP_MIN, dishPrepMin: new Map() };
  if (error || !data?.length) return (cache = stats);

  type Row = { confirmed_at: string | null; preparing_at: string | null; ready_at: string; order_items: { menu_item_id: string | null }[] };
  const queue: number[] = [];
  const prep: number[] = [];
  const perDish = new Map<string, number[]>();
  for (const o of data as Row[]) {
    if (o.confirmed_at && o.preparing_at) queue.push(minutes(o.confirmed_at, o.preparing_at));
    if (!o.preparing_at) continue;
    const p = minutes(o.preparing_at, o.ready_at);
    if (p <= 0 || p > 120) continue; // ignore forgotten tickets
    prep.push(p);
    for (const it of o.order_items ?? []) if (it.menu_item_id) perDish.set(it.menu_item_id, [...(perDish.get(it.menu_item_id) ?? []), p]);
  }
  // medians resist the odd ticket someone forgot to bump
  if (queue.length >= 5) stats.queueMin = median(queue.filter((q) => q >= 0 && q < 90));
  if (prep.length >= 5) stats.prepMin = median(prep);
  for (const [id, xs] of perDish) if (xs.length >= 3) stats.dishPrepMin.set(id, median(xs));
  return (cache = stats);
}

export interface Eta {
  minutes: number; // whole minutes from now, at least 1
  readyBy: string; // ISO time
}

export async function estimateReady(
  db: SupabaseClient,
  order: { id: string; status: string; created_at: string; confirmed_at?: string | null; preparing_at?: string | null; items: (string | null)[] },
): Promise<Eta | null> {
  if (order.status !== "confirmed" && order.status !== "preparing") return null;
  try {
    const stats = await loadStats(db);
    const now = new Date().toISOString();
    const prep = Math.max(stats.prepMin, ...order.items.map((id) => (id && stats.dishPrepMin.get(id)) || 0));

    let remaining: number;
    if (order.status === "preparing") {
      remaining = prep - minutes(order.preparing_at ?? order.created_at, now);
    } else {
      const confirmedAt = order.confirmed_at ?? order.created_at;
      const { count } = await db
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("status", "confirmed")
        .lt("created_at", order.created_at)
        .gte("created_at", new Date(Date.now() - 12 * 3_600_000).toISOString());
      const queue = Math.max(stats.queueMin, (count ?? 0) * MIN_PER_ORDER_AHEAD);
      remaining = Math.max(1, queue - minutes(confirmedAt, now)) + prep;
    }
    const m = Math.max(1, Math.ceil(remaining));
    return { minutes: m, readyBy: new Date(Date.now() + m * 60_000).toISOString() };
  } catch {
    return null;
  }
}
