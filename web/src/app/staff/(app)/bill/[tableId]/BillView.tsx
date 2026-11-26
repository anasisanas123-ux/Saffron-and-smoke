"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Order } from "@/lib/types";
import { pkr } from "@/lib/format";
import { billSlipsHtml, printHtml } from "@/lib/print";
import SplitBill, { type BillLine } from "@/components/SplitBill";

/** Everything a table still has to pay (last 12 hours), with split + print + mark paid. */
export default function BillView({ tableId }: { tableId: string }) {
  const supabase = createClient();
  const [label, setLabel] = useState("");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 12 * 3_600_000).toISOString();
    const [t, o] = await Promise.all([
      supabase.from("restaurant_tables").select("label").eq("id", tableId).maybeSingle(),
      supabase
        .from("orders")
        .select("*, order_items(*)")
        .eq("table_id", tableId)
        .gte("created_at", since)
        .neq("status", "cancelled")
        .neq("payment_status", "paid")
        .order("created_at"),
    ]);
    setLabel(t.data?.label ?? "Table");
    setOrders((o.data ?? []) as Order[]);
  }, [supabase, tableId]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  // Same dish across several orders → one line
  const lines: BillLine[] = useMemo(() => {
    const map = new Map<string, BillLine>();
    for (const o of orders ?? [])
      for (const it of o.order_items ?? []) {
        const key = `${it.menu_item_id ?? it.name}:${it.unit_price}`;
        const l = map.get(key) ?? { key, name: it.name, unit_price: it.unit_price, quantity: 0 };
        l.quantity += it.quantity;
        map.set(key, l);
      }
    return [...map.values()];
  }, [orders]);
  const total = (orders ?? []).reduce((s, o) => s + o.total, 0);
  const subtotal = lines.reduce((s, l) => s + l.unit_price * l.quantity, 0);

  function printFull() {
    printHtml(
      billSlipsHtml(`${label} · ${new Date().toLocaleString()}`, [
        { person: "Bill", lines: lines.map((l) => ({ name: `${l.quantity}× ${l.name}`, amount: l.unit_price * l.quantity })), extras: total - subtotal, total },
      ]),
      `Bill ${label}`,
    );
  }

  async function markPaid(clean: boolean) {
    if (!orders?.length || !confirm(`Mark ${pkr(total)} as paid for ${label}?`)) return;
    setBusy(true);
    const ids = orders.map((o) => o.id);
    const { error } = await supabase.from("orders").update({ payment_status: "paid", paid_at: new Date().toISOString() }).in("id", ids);
    if (!error) {
      await supabase.from("table_requests").update({ status: "done", resolved_at: new Date().toISOString() }).eq("table_id", tableId).eq("kind", "bill").eq("status", "open");
      if (clean) await supabase.from("restaurant_tables").update({ status: "needs_cleaning", status_source: "manual", status_updated_at: new Date().toISOString() }).eq("id", tableId);
    }
    setMsg(error ? error.message : "✓ Paid");
    setBusy(false);
    load();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/staff/tables" className="text-sm text-stone-500 hover:text-stone-800">
          ← Floor
        </Link>
        <h1 className="mr-auto text-2xl font-bold text-stone-900">Bill · {label}</h1>
        {msg && <span className="text-sm text-green-700">{msg}</span>}
      </div>

      {orders === null ? (
        <div className="h-40 animate-pulse rounded-2xl bg-white" />
      ) : orders.length === 0 ? (
        <div className="rounded-2xl bg-white p-8 text-center text-stone-500 ring-1 ring-stone-200">Nothing to pay for this table. ✅</div>
      ) : (
        <>
          <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200">
            <p className="mb-2 text-xs text-stone-500">
              {orders.length} unpaid order{orders.length > 1 ? "s" : ""}: {orders.map((o) => `#${o.order_number}`).join(", ")}
            </p>
            <ul className="divide-y divide-stone-100 text-sm">
              {lines.map((l) => (
                <li key={l.key} className="flex justify-between py-1.5">
                  <span>
                    {l.quantity} × {l.name}
                  </span>
                  <span className="tabular-nums">{pkr(l.unit_price * l.quantity)}</span>
                </li>
              ))}
              {total !== subtotal && (
                <li className="flex justify-between py-1.5 text-stone-500">
                  <span>Tax / charges</span>
                  <span className="tabular-nums">{pkr(total - subtotal)}</span>
                </li>
              )}
              <li className="flex justify-between pt-2 text-lg font-bold">
                <span>Total</span>
                <span className="tabular-nums">{pkr(total)}</span>
              </li>
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={printFull} className="rounded-xl bg-white px-4 py-2 text-sm font-semibold ring-1 ring-stone-300">
                🖨 Print bill
              </button>
              <button disabled={busy} onClick={() => markPaid(false)} className="rounded-xl bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                ✓ Mark paid
              </button>
              <button disabled={busy} onClick={() => markPaid(true)} className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                ✓ Paid & table needs cleaning
              </button>
            </div>
          </section>

          <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200">
            <h2 className="mb-3 font-semibold text-stone-900">Split the bill</h2>
            <SplitBill lines={lines} total={total} onPrint={(slips) => printHtml(billSlipsHtml(label, slips), `Split bill ${label}`)} />
          </section>
        </>
      )}
    </div>
  );
}
