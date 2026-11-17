"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { pkr } from "@/lib/format";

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
  order_items: { name: string; unit_price: number; quantity: number; note: string }[];
  restaurant_tables: { label: string } | null;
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

  return (
    <Shell>
      <div className="text-center">
        <p className="text-sm text-stone-500">{order.restaurant_tables?.label}</p>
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
            {STEPS.map((s, i) => (
              <li key={s.key} className={`rounded-2xl p-3 text-center transition ${i <= stepIndex ? "bg-amber-100" : "bg-stone-100 opacity-60"}`}>
                <div className={`text-2xl ${i === stepIndex ? "animate-bounce" : ""}`}>{s.icon}</div>
                <div className="mt-1 text-xs font-semibold text-stone-800">{s.label}</div>
              </li>
            ))}
          </ol>
        )
      )}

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
        {order.total !== order.subtotal && (
          <li className="flex justify-between py-2 text-sm text-stone-500">
            <span>Tax</span>
            <span>{pkr(order.total - order.subtotal)}</span>
          </li>
        )}
        <li className="flex justify-between pt-3 font-bold">
          <span>Total</span>
          <span>{pkr(order.total)}</span>
        </li>
      </ul>

      <p className="text-center text-sm text-stone-500">
        {order.payment_status === "paid" ? "✅ Paid" : order.payment_method === "cash" ? "💵 Pay at the counter" : "⏳ Not paid yet"}
      </p>

      <Link href="/menu" className="block rounded-2xl bg-stone-900 py-3 text-center font-semibold text-white">
        Order more
      </Link>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto min-h-dvh max-w-md space-y-5 bg-stone-50 px-4 py-8">{children}</main>;
}

function Banner({ tone, children }: { tone: "green" | "red" | "amber"; children: React.ReactNode }) {
  const cls = { green: "bg-green-50 text-green-800", red: "bg-red-50 text-red-800", amber: "bg-amber-50 text-amber-900" }[tone];
  return <p className={`rounded-xl p-3 text-center text-sm font-medium ${cls}`}>{children}</p>;
}
