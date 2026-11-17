"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Order, OrderStatus } from "@/lib/types";
import { pkr, timeAgo } from "@/lib/format";

const COLUMNS: { status: OrderStatus; title: string; next?: OrderStatus; nextLabel?: string; tint: string }[] = [
  { status: "confirmed", title: "New", next: "preparing", nextLabel: "Start cooking", tint: "border-t-blue-500" },
  { status: "preparing", title: "Preparing", next: "ready", nextLabel: "Mark ready", tint: "border-t-amber-500" },
  { status: "ready", title: "Ready to serve", next: "served", nextLabel: "Served", tint: "border-t-green-500" },
];

export default function KitchenBoard() {
  const supabase = createClient();
  const [orders, setOrders] = useState<Order[]>([]);
  const [, setTick] = useState(0);
  const [live, setLive] = useState(false);
  const knownNew = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString();
    const { data } = await supabase
      .from("orders")
      .select("*, order_items(*), restaurant_tables(code, label)")
      .gte("created_at", since)
      .in("status", ["pending", "confirmed", "preparing", "ready"])
      .order("created_at", { ascending: true });
    const list = (data ?? []) as Order[];

    // Beep when a new order appears in "New"
    const newIds = new Set(list.filter((o) => o.status === "confirmed").map((o) => o.id));
    if (knownNew.current && [...newIds].some((id) => !knownNew.current!.has(id))) beep();
    knownNew.current = newIds;
    setOrders(list);
  }, [supabase]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const channel = supabase
      .channel("kitchen-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => load())
      .subscribe((status: string) => setLive(status === "SUBSCRIBED"));
    const poll = setInterval(load, 30000); // safety net if realtime drops
    const clock = setInterval(() => setTick((t) => t + 1), 15000);
    return () => {
      clearTimeout(first);
      supabase.removeChannel(channel);
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [supabase, load]);

  async function setStatus(id: string, status: OrderStatus) {
    setOrders((os) => os.map((o) => (o.id === id ? { ...o, status } : o)));
    await supabase.from("orders").update({ status }).eq("id", id);
    load();
  }

  async function markPaid(id: string) {
    await supabase.from("orders").update({ payment_status: "paid", paid_at: new Date().toISOString() }).eq("id", id);
    load();
  }

  const awaitingPayment = orders.filter((o) => o.status === "pending");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-stone-900">Kitchen</h1>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${live ? "bg-green-100 text-green-800" : "bg-stone-200 text-stone-600"}`}>
          {live ? "● Live" : "○ Connecting…"}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const list = orders.filter((o) => o.status === col.status);
          return (
            <section key={col.status} className={`rounded-2xl border-t-4 bg-white p-3 shadow-sm ${col.tint}`}>
              <h2 className="mb-3 flex items-center justify-between font-semibold text-stone-800">
                {col.title}
                <span className="rounded-full bg-stone-100 px-2 text-sm">{list.length}</span>
              </h2>
              <div className="space-y-3">
                {list.length === 0 && <p className="py-6 text-center text-sm text-stone-400">Nothing here</p>}
                {list.map((o) => (
                  <article key={o.id} className="rounded-xl border border-stone-200 p-3">
                    <div className="flex items-baseline justify-between">
                      <p className="text-lg font-bold">
                        #{o.order_number} · {o.restaurant_tables?.label ?? "No table"}
                      </p>
                      <span className="text-xs text-stone-500">{timeAgo(o.created_at)}</span>
                    </div>
                    <ul className="my-2 space-y-1">
                      {o.order_items?.map((it) => (
                        <li key={it.id} className="text-sm">
                          <span className="font-semibold">{it.quantity}×</span> {it.name}
                          {it.note && <span className="block pl-5 text-xs italic text-red-700">→ {it.note}</span>}
                        </li>
                      ))}
                    </ul>
                    {o.customer_note && <p className="mb-2 rounded-lg bg-yellow-50 p-2 text-xs text-yellow-900">📝 {o.customer_note}</p>}
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                          o.payment_status === "paid" ? "bg-green-100 text-green-800" : "bg-orange-100 text-orange-800"
                        }`}
                      >
                        {o.payment_status === "paid" ? "PAID" : `UNPAID · ${o.payment_method}`} · {pkr(o.total)}
                      </span>
                      {o.payment_status !== "paid" && o.payment_method === "cash" && (
                        <button onClick={() => markPaid(o.id)} className="text-xs font-medium text-stone-600 underline">
                          mark paid
                        </button>
                      )}
                      <div className="ml-auto flex gap-2">
                        <button
                          onClick={() => confirm(`Cancel order #${o.order_number}?`) && setStatus(o.id, "cancelled")}
                          className="rounded-lg px-2 py-1.5 text-xs text-stone-500 hover:bg-red-50 hover:text-red-700"
                        >
                          Cancel
                        </button>
                        {col.next && (
                          <button onClick={() => setStatus(o.id, col.next!)} className="rounded-lg bg-stone-900 px-3 py-1.5 text-sm font-semibold text-white">
                            {col.nextLabel}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {awaitingPayment.length > 0 && (
        <section className="rounded-2xl bg-white p-3 shadow-sm">
          <h2 className="mb-2 text-sm font-semibold text-stone-500">Waiting for online payment ({awaitingPayment.length})</h2>
          <div className="flex flex-wrap gap-2">
            {awaitingPayment.map((o) => (
              <span key={o.id} className="rounded-lg bg-stone-100 px-3 py-1 text-sm text-stone-600">
                #{o.order_number} · {o.restaurant_tables?.label} · {pkr(o.total)} · {timeAgo(o.created_at)}
                <button onClick={() => setStatus(o.id, "confirmed")} className="ml-2 text-xs underline" title="Send to kitchen anyway (customer will pay at counter)">
                  send to kitchen
                </button>
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function beep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    /* audio blocked until the user interacts with the page */
  }
}
