"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Order, OrderStatus } from "@/lib/types";
import { pkr, timeAgo } from "@/lib/format";
import { beep } from "@/lib/beep";
import { kitchenTicketHtml, printHtml } from "@/lib/print";

const COLUMNS: { status: OrderStatus; title: string; next?: OrderStatus; nextLabel?: string; tint: string }[] = [
  { status: "confirmed", title: "New", next: "preparing", nextLabel: "Start cooking", tint: "border-t-blue-500" },
  { status: "preparing", title: "Preparing", next: "ready", nextLabel: "Mark ready", tint: "border-t-amber-500" },
  { status: "ready", title: "Ready to serve", next: "served", nextLabel: "Served", tint: "border-t-green-500" },
];

const TYPE = {
  dine_in: { badge: "", served: "Served" },
  takeaway: { badge: "🥡 TAKEAWAY", served: "Picked up" },
  delivery: { badge: "🛵 DELIVERY", served: "Sent out" },
} as const;

const AUTO_PRINT_KEY = "kitchen-auto-print";

function readAutoPrint(): boolean {
  try {
    return localStorage.getItem(AUTO_PRINT_KEY) === "1";
  } catch {
    return false;
  }
}

export default function KitchenBoard() {
  const supabase = createClient();
  const [orders, setOrders] = useState<Order[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [live, setLive] = useState(false);
  const [lateAfter, setLateAfter] = useState(20);
  const [autoPrint, setAutoPrint] = useState(false);
  const knownNew = useRef<Set<string> | null>(null);
  const knownLate = useRef<Set<string>>(new Set());
  const autoPrintRef = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => {
      const v = readAutoPrint();
      autoPrintRef.current = v;
      setAutoPrint(v);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString();
    const { data } = await supabase
      .from("orders")
      .select("*, order_items(*), restaurant_tables(code, label)")
      .gte("created_at", since)
      .in("status", ["pending", "confirmed", "preparing", "ready"])
      .order("created_at", { ascending: true });
    const list = (data ?? []) as Order[];

    // Beep (and print, if switched on) when a new order lands in "New"
    const fresh = list.filter((o) => o.status === "confirmed" && knownNew.current && !knownNew.current.has(o.id));
    if (fresh.length) {
      beep();
      if (autoPrintRef.current) printHtml(fresh.map(kitchenTicketHtml).join('<div style="page-break-after:always"></div>'), "Kitchen tickets");
    }
    knownNew.current = new Set(list.filter((o) => o.status === "confirmed").map((o) => o.id));
    setOrders(list);
  }, [supabase]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    supabase
      .from("restaurant_settings")
      .select("late_after_minutes")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }: { data: { late_after_minutes: number } | null }) => data && setLateAfter(data.late_after_minutes));
    const channel = supabase
      .channel("kitchen-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => load())
      .subscribe((status: string) => setLive(status === "SUBSCRIBED"));
    const poll = setInterval(load, 30000); // safety net if realtime drops
    const clock = setInterval(() => setNow(Date.now()), 15000);
    return () => {
      clearTimeout(first);
      supabase.removeChannel(channel);
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [supabase, load]);

  // minutes since the order reached the kitchen
  const age = (o: Order) => (now - new Date(o.confirmed_at ?? o.created_at).getTime()) / 60_000;
  const isLate = (o: Order) => o.status !== "ready" && age(o) > lateAfter;

  // Alarm once when an order turns late
  useEffect(() => {
    const late = orders.filter(isLate).map((o) => o.id);
    if (late.some((id) => !knownLate.current.has(id))) beep(440, 2);
    knownLate.current = new Set(late);
  });

  async function setStatus(id: string, status: OrderStatus) {
    setOrders((os) => os.map((o) => (o.id === id ? { ...o, status } : o)));
    await supabase.from("orders").update({ status }).eq("id", id);
    load();
  }

  async function markPaid(id: string) {
    await supabase.from("orders").update({ payment_status: "paid", paid_at: new Date().toISOString() }).eq("id", id);
    load();
  }

  function toggleAutoPrint() {
    const v = !autoPrint;
    autoPrintRef.current = v;
    setAutoPrint(v);
    try {
      localStorage.setItem(AUTO_PRINT_KEY, v ? "1" : "0");
    } catch {
      /* ignore */
    }
  }

  const awaitingPayment = orders.filter((o) => o.status === "pending");
  const lateCount = orders.filter(isLate).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold text-stone-900">Kitchen</h1>
        {lateCount > 0 && <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white">⏰ {lateCount} late</span>}
        <label className="flex cursor-pointer items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-medium text-stone-700 shadow-sm" title="Print a ticket for every new order. For silent printing start Chrome with --kiosk-printing.">
          <input type="checkbox" checked={autoPrint} onChange={toggleAutoPrint} className="accent-amber-600" />
          🖨 Auto-print new orders
        </label>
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
                {list.map((o) => {
                  const type = TYPE[o.order_type ?? "dine_in"];
                  const mins = Math.floor(age(o));
                  const late = isLate(o);
                  const warn = !late && o.status !== "ready" && mins > lateAfter * 0.75;
                  return (
                    <article key={o.id} className={`rounded-xl border p-3 ${late ? "border-red-400 bg-red-50" : warn ? "border-amber-300 bg-amber-50/50" : "border-stone-200"}`}>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-lg font-bold">
                          #{o.order_number} · {o.order_type && o.order_type !== "dine_in" ? o.customer_name : (o.restaurant_tables?.label ?? "No table")}
                        </p>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums ${late ? "bg-red-600 text-white" : warn ? "bg-amber-200 text-amber-950" : "text-stone-500"}`}
                          title={`Received ${timeAgo(o.confirmed_at ?? o.created_at)}`}
                        >
                          {late ? "⏰ " : ""}
                          {mins} min
                        </span>
                      </div>
                      {type.badge && (
                        <p className="mt-1 text-xs font-semibold text-stone-700">
                          <span className="rounded bg-stone-900 px-1.5 py-0.5 text-white">{type.badge}</span> {o.customer_phone && <a href={`tel:${o.customer_phone}`} className="underline">{o.customer_phone}</a>}
                          {o.order_type === "delivery" && o.delivery_address && <span className="mt-1 block font-normal text-stone-600">📍 {o.delivery_address}</span>}
                        </p>
                      )}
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
                        <div className="ml-auto flex gap-1">
                          <button onClick={() => printHtml(kitchenTicketHtml(o), `Order ${o.order_number}`)} className="rounded-lg px-2 py-1.5 text-xs text-stone-500 hover:bg-stone-100" title="Print ticket">
                            🖨
                          </button>
                          <button
                            onClick={() => confirm(`Cancel order #${o.order_number}?`) && setStatus(o.id, "cancelled")}
                            className="rounded-lg px-2 py-1.5 text-xs text-stone-500 hover:bg-red-50 hover:text-red-700"
                          >
                            Cancel
                          </button>
                          {col.next && (
                            <button onClick={() => setStatus(o.id, col.next!)} className="rounded-lg bg-stone-900 px-3 py-1.5 text-sm font-semibold text-white">
                              {col.next === "served" ? type.served : col.nextLabel}
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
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
                #{o.order_number} · {o.restaurant_tables?.label ?? o.customer_name} · {pkr(o.total)} · {timeAgo(o.created_at)}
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
