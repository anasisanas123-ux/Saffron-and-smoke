"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { pkr } from "@/lib/format";
import { cartTotal, useCart } from "@/store/cart";

const ONLINE_PAYMENTS = process.env.NEXT_PUBLIC_ONLINE_PAYMENTS === "true";

export default function CartDrawer({ tableToken, demo, onClose }: { tableToken: string | null; demo: boolean; onClose: () => void }) {
  const { lines, setQty, setNote, clear, setTable } = useCart();
  const [note, setOrderNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ orderNumber: number; total: number } | null>(null);
  const [demoTable, setDemoTable] = useState("1");
  const subtotal = cartTotal(lines);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  async function placeOrder() {
    let token = tableToken;
    if (!token && demo) {
      token = `demo-T${demoTable}`;
      setTable(token);
    }
    if (!token) {
      setError("Please scan the QR code on your table to place an order.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableToken: token,
          paymentMethod: "cash",
          note,
          items: lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity, note: l.note })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong");
      if (data.demo) {
        setDone({ orderNumber: data.orderNumber, total: data.total });
        clear();
        setBusy(false);
        return;
      }
      clear();
      window.location.href = data.checkoutUrl ?? data.orderUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Your order">
      <motion.div className="absolute inset-0 bg-black/70 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", bounce: 0.1, duration: 0.5 }}
        className="theme-dark relative flex h-dvh w-full max-w-md flex-col border-l border-white/10 bg-stone-900"
      >
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <h2 className="font-display text-2xl font-semibold">{done ? "Order placed" : "Your order"}</h2>
          <button onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-white/5 hover:bg-white/10">
            ✕
          </button>
        </header>

        {done ? (
          <Success orderNumber={done.orderNumber} total={done.total} demo={demo} onClose={onClose} />
        ) : lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center text-white/60">
            <motion.div animate={{ rotate: [0, -10, 10, 0] }} transition={{ repeat: Infinity, duration: 2.5 }} className="text-6xl">
              🍽️
            </motion.div>
            <p>Your order is empty.<br />Tap + on any dish to add it.</p>
            <button onClick={onClose} className="btn-ghost">Browse menu</button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-5 py-3">
              <ul>
                <AnimatePresence initial={false}>
                  {lines.map((l) => (
                    <motion.li
                      key={l.itemId}
                      layout
                      initial={{ opacity: 0, x: 40 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -60, height: 0, paddingTop: 0, paddingBottom: 0 }}
                      className="border-b border-white/5 py-4"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-amber-400/20 to-orange-500/5">
                          {l.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={l.image} alt="" className={`h-full w-full ${l.image.includes("/covers/") ? "object-contain p-1" : "object-cover"}`} />
                          ) : (
                            <div className="grid h-full place-items-center text-2xl">🍽️</div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{l.name}</p>
                          <p className="text-sm text-amber-300">{pkr(l.price * l.quantity)}</p>
                        </div>
                        <div className="flex items-center rounded-full border border-white/15 bg-white/5">
                          <button onClick={() => setQty(l.itemId, l.quantity - 1)} className="h-9 w-9 text-lg" aria-label="Less">
                            {l.quantity === 1 ? "🗑" : "−"}
                          </button>
                          <span className="w-5 text-center text-sm font-bold tabular-nums">{l.quantity}</span>
                          <button onClick={() => setQty(l.itemId, l.quantity + 1)} className="h-9 w-9 text-lg" aria-label="More">+</button>
                        </div>
                      </div>
                      <input
                        value={l.note}
                        onChange={(e) => setNote(l.itemId, e.target.value)}
                        placeholder="Add a note for the kitchen"
                        maxLength={200}
                        className="mt-2 w-full rounded-xl border border-transparent bg-transparent px-0 py-1 text-xs text-white/70 placeholder:text-white/30 outline-none focus:border-white/10 focus:bg-white/5 focus:px-3"
                      />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>

              <textarea
                value={note}
                onChange={(e) => setOrderNote(e.target.value)}
                placeholder="Anything else? (allergies, occasion…)"
                maxLength={500}
                rows={2}
                className="mt-4 w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm placeholder:text-white/35 outline-none focus:border-amber-300/60"
              />

              {!tableToken && demo && (
                <label className="mt-4 flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm">
                  <span className="text-white/70">Your table <span className="text-white/40">(demo — normally from the QR)</span></span>
                  <select value={demoTable} onChange={(e) => setDemoTable(e.target.value)} className="rounded-lg bg-stone-800 px-2 py-1">
                    {Array.from({ length: 12 }, (_, i) => (
                      <option key={i} value={String(i + 1)}>Table {i + 1}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <footer className="space-y-3 border-t border-white/10 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
              <div className="flex items-baseline justify-between">
                <span className="text-white/60">Total</span>
                <motion.span key={subtotal} initial={{ y: -6, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }} className="font-display text-3xl font-semibold">
                  {pkr(subtotal)}
                </motion.span>
              </div>
              {!ONLINE_PAYMENTS && <p className="text-xs text-white/45">💵 Pay at the counter or to your waiter after your meal.</p>}
              {error && <p className="rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{error}</p>}
              <button onClick={placeOrder} disabled={busy} className="btn-primary h-14 w-full text-base">
                {busy ? <Spinner /> : "Send order to kitchen"}
              </button>
            </footer>
          </>
        )}
      </motion.aside>
    </div>
  );
}

function Success({ orderNumber, total, demo, onClose }: { orderNumber: number; total: number; demo: boolean; onClose: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 p-8 text-center">
      <motion.div
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: "spring", bounce: 0.5, duration: 0.7 }}
        className="grid h-24 w-24 place-items-center rounded-full bg-gradient-to-br from-emerald-300 to-emerald-500 shadow-2xl shadow-emerald-500/30"
      >
        <svg viewBox="0 0 24 24" className="h-12 w-12 text-stone-950" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.3, duration: 0.5 }} />
        </svg>
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}>
        <p className="text-sm uppercase tracking-[0.2em] text-white/50">Order</p>
        <p className="font-display text-5xl font-semibold">#{orderNumber}</p>
        <p className="mt-3 text-white/60">The kitchen has your order. Total {pkr(total)} — pay at the counter.</p>
        {demo && <p className="mt-4 rounded-xl bg-amber-300/10 px-4 py-2 text-xs text-amber-200">Demo mode — connect Supabase to send real orders to the kitchen screen.</p>}
      </motion.div>
      <button onClick={onClose} className="btn-ghost">Back to menu</button>
    </div>
  );
}

function Spinner() {
  return <span className="h-5 w-5 animate-spin rounded-full border-2 border-stone-950/30 border-t-stone-950" />;
}
