"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { pkr } from "@/lib/format";
import GameCorner from "@/components/games/GameCorner";
import SplitBill from "@/components/SplitBill";

interface CustomerOrder {
  id: string;
  order_number: number;
  status: "pending" | "confirmed" | "preparing" | "ready" | "served" | "cancelled";
  payment_method: "online" | "cash";
  payment_status: "unpaid" | "paid" | "failed" | "refunded";
  subtotal: number;
  total: number;
  customer_note: string;
  created_at: string;
  order_items: { menu_item_id: string | null; name: string; unit_price: number; quantity: number; note: string }[];
  restaurant_tables: { label: string } | null;
  reviewed: boolean | null;
  order_type: "dine_in" | "takeaway" | "delivery";
  delivery_fee: number;
  has_table: boolean;
  eta: { minutes: number; readyBy: string } | null;
  requests: string[];
}

const STEPS = [
  { key: "confirmed", label: "Received", icon: "📝" },
  { key: "preparing", label: "Cooking", icon: "👨‍🍳" },
  { key: "ready", label: "Ready", icon: "🛎️" },
  { key: "served", label: "Served", icon: "😋" },
] as const;

export default function OrderStatusView({ id, viewKey, payment }: { id: string; viewKey: string; payment: string | null }) {
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let stop = false;
    async function load() {
      const res = await fetch(`/api/orders/${id}?key=${encodeURIComponent(viewKey)}`, { cache: "no-store" });
      if (stop) return;
      if (!res.ok) return setNotFound(true);
      setOrder(await res.json());
    }
    load();
    const t = setInterval(load, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [id, viewKey]);

  if (notFound) {
    return <Shell><p className="text-center text-stone-600">Order not found.</p></Shell>;
  }
  if (!order) {
    return <Shell><div className="h-40 animate-pulse rounded-2xl bg-stone-100" /></Shell>;
  }

  const awaitingPayment = order.payment_method === "online" && order.payment_status !== "paid";
  const stepIndex = STEPS.findIndex((s) => s.key === order.status);
  const offTable = order.order_type !== "dine_in";
  const steps = STEPS.map((s) => (s.key === "served" && offTable ? { ...s, label: order.order_type === "delivery" ? "On the way" : "Picked up", icon: order.order_type === "delivery" ? "🛵" : "🥡" } : s));
  const tax = order.total - order.subtotal - order.delivery_fee;

  return (
    <Shell>
      <div className="text-center">
        <p className="text-sm text-stone-500">{order.restaurant_tables?.label ?? (order.order_type === "delivery" ? "🛵 Delivery" : "🥡 Takeaway")}</p>
        <h1 className="text-3xl font-bold text-stone-900">Order #{order.order_number}</h1>
      </div>

      {payment === "success" && order.payment_status === "paid" && (
        <Banner tone="green">Payment received — thank you!</Banner>
      )}
      {(payment === "cancelled" || payment === "unverified") && awaitingPayment && (
        <Banner tone="red">Payment was not completed. You can pay at the counter, or order again.</Banner>
      )}
      {order.status === "cancelled" && <Banner tone="red">This order was cancelled. Please ask our staff.</Banner>}

      {awaitingPayment && order.status === "pending" ? (
        <Banner tone="amber">Waiting for payment confirmation… this page updates automatically.</Banner>
      ) : (
        order.status !== "cancelled" && (
          <ol className="grid grid-cols-4 gap-2">
            {steps.map((s, i) => (
              <li key={s.key} className={`rounded-2xl p-3 text-center transition ${i <= stepIndex ? "bg-amber-100" : "bg-stone-100 opacity-60"}`}>
                <div className={`text-2xl ${i === stepIndex ? "animate-bounce" : ""}`}>{s.icon}</div>
                <div className="mt-1 text-xs font-semibold text-stone-800">{s.label}</div>
              </li>
            ))}
          </ol>
        )
      )}

      {order.eta && (
        <div className="rounded-2xl bg-white p-4 text-center shadow-sm ring-1 ring-stone-100">
          <p className="text-sm text-stone-500">{order.status === "preparing" ? "Being cooked now — ready in about" : "Estimated ready in about"}</p>
          <p className="text-4xl font-bold tabular-nums text-stone-900">{order.eta.minutes} min</p>
          <p className="text-xs text-stone-400">
            around {new Date(order.eta.readyBy).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · based on how busy the kitchen is
          </p>
        </div>
      )}
      {order.status === "ready" && <Banner tone="green">{offTable ? (order.order_type === "delivery" ? "Your order is packed and leaving soon! 🛵" : "Your order is ready for pickup at the counter! 🥡") : "Your food is ready and on its way to your table! 🛎️"}</Banner>}

      {order.has_table && order.status !== "cancelled" && <TableButtons orderId={order.id} viewKey={viewKey} open={order.requests} />}

      <ul className="divide-y divide-stone-100 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-100">
        {order.order_items.map((it, i) => (
          <li key={i} className="flex justify-between py-2 text-sm">
            <span>
              {it.quantity} × {it.name}
              {it.note && <span className="block text-xs text-stone-500">“{it.note}”</span>}
            </span>
            <span className="font-medium">{pkr(it.unit_price * it.quantity)}</span>
          </li>
        ))}
        {tax !== 0 && (
          <li className="flex justify-between py-2 text-sm text-stone-500">
            <span>Tax</span>
            <span>{pkr(tax)}</span>
          </li>
        )}
        {order.delivery_fee > 0 && (
          <li className="flex justify-between py-2 text-sm text-stone-500">
            <span>Delivery</span>
            <span>{pkr(order.delivery_fee)}</span>
          </li>
        )}
        <li className="flex justify-between pt-3 font-bold">
          <span>Total</span>
          <span>{pkr(order.total)}</span>
        </li>
      </ul>

      {["confirmed", "preparing", "pending"].includes(order.status) && <GameCorner />}

      {order.status === "served" && order.reviewed !== null && (
        <ReviewForm orderId={order.id} viewKey={viewKey} items={order.order_items} alreadyReviewed={order.reviewed} />
      )}

      {order.status !== "cancelled" && order.payment_status !== "paid" && !offTable && (
        <details className="group rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-100">
          <summary className="cursor-pointer list-none font-semibold text-stone-900">
            ➗ Split the bill <span className="text-sm font-normal text-stone-500">— see what each person owes</span>
          </summary>
          <div className="mt-4">
            <SplitBill lines={order.order_items.map((it, i) => ({ key: `${it.menu_item_id ?? it.name}-${i}`, name: it.name, unit_price: it.unit_price, quantity: it.quantity }))} total={order.total} />
          </div>
        </details>
      )}

      <p className="text-center text-sm text-stone-500">
        {order.payment_status === "paid" ? "✅ Paid" : order.payment_method === "cash" ? (order.order_type === "delivery" ? "💵 Cash on delivery" : order.order_type === "takeaway" ? "💵 Pay when you pick up" : "💵 Pay at the counter") : "⏳ Not paid yet"}
      </p>

      <Link href="/menu" className="block rounded-2xl bg-stone-900 py-3 text-center font-semibold text-white">
        Order more
      </Link>
    </Shell>
  );
}

function TableButtons({ orderId, viewKey, open }: { orderId: string; viewKey: string; open: string[] }) {
  const [sent, setSent] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const waiting = (k: string) => open.includes(k) || sent.includes(k);
  async function call(kind: "waiter" | "bill") {
    setError(null);
    const res = await fetch("/api/tables/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, orderId, key: viewKey }) });
    if (res.ok) setSent((s) => [...s, kind]);
    else setError((await res.json().catch(() => ({}))).error ?? "Could not reach staff");
  }
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {(["waiter", "bill"] as const).map((k) => (
          <button
            key={k}
            onClick={() => call(k)}
            disabled={waiting(k)}
            className="rounded-2xl bg-white px-3 py-3 text-sm font-semibold text-stone-800 shadow-sm ring-1 ring-stone-200 transition hover:ring-amber-300 disabled:bg-green-50 disabled:text-green-800 disabled:ring-green-200"
          >
            {k === "waiter" ? (waiting(k) ? "🔔 Waiter is coming" : "🔔 Call waiter") : waiting(k) ? "🧾 Bill on its way" : "🧾 Request bill"}
          </button>
        ))}
      </div>
      {error && <p className="text-center text-sm text-red-600">{error}</p>}
    </div>
  );
}

function StarInput({ value, onChange, label, size = "text-3xl" }: { value: number; onChange: (v: number) => void; label: string; size?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex">
      {[1, 2, 3, 4, 5].map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          aria-label={`${s} star${s > 1 ? "s" : ""}`}
          onClick={() => onChange(s)}
          className={`${size} px-0.5 leading-none transition active:scale-90 ${s <= value ? "text-amber-500" : "text-stone-300"}`}
        >
          ★
        </button>
      ))}
    </div>
  );
}

function ReviewForm({
  orderId,
  viewKey,
  items,
  alreadyReviewed,
}: {
  orderId: string;
  viewKey: string;
  items: CustomerOrder["order_items"];
  alreadyReviewed: boolean;
}) {
  const dishes = [...new Map(items.filter((i) => i.menu_item_id).map((i) => [i.menu_item_id!, i.name])).entries()];
  const [rating, setRating] = useState(0);
  const [dishRatings, setDishRatings] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(alreadyReviewed);

  if (done) return <Banner tone="green">Thanks for your review! 🙏</Banner>;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!rating) return setError("Please choose an overall rating.");
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/orders/${orderId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        key: viewKey,
        rating,
        comment,
        items: Object.entries(dishRatings).map(([menuItemId, r]) => ({ menuItemId, rating: r })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok || res.status === 409) setDone(true);
    else setError(data.error ?? "Could not send your review");
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-100">
      <div className="text-center">
        <h2 className="font-semibold text-stone-900">How was your meal?</h2>
        <div className="mt-2 flex justify-center">
          <StarInput value={rating} onChange={setRating} label="Overall rating" />
        </div>
      </div>
      {dishes.length > 0 && (
        <ul className="space-y-2 border-t border-stone-100 pt-3">
          {dishes.map(([id, name]) => (
            <li key={id} className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate text-stone-700">{name}</span>
              <StarInput value={dishRatings[id] ?? 0} onChange={(v) => setDishRatings((d) => ({ ...d, [id]: v }))} label={`Rating for ${name}`} size="text-xl" />
            </li>
          ))}
        </ul>
      )}
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={1000}
        rows={3}
        placeholder="Anything you'd like to tell us? (optional)"
        className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-amber-500"
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button disabled={busy} className="w-full rounded-xl bg-amber-600 py-3 font-semibold text-white disabled:opacity-60">
        {busy ? "Sending…" : "Send review"}
      </button>
    </form>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto min-h-dvh max-w-md space-y-5 bg-stone-50 px-4 py-8">{children}</main>;
}

function Banner({ tone, children }: { tone: "green" | "red" | "amber"; children: React.ReactNode }) {
  const cls = { green: "bg-green-50 text-green-800", red: "bg-red-50 text-red-800", amber: "bg-amber-50 text-amber-900" }[tone];
  return <p className={`rounded-xl p-3 text-center text-sm font-medium ${cls}`}>{children}</p>;
}
