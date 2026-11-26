"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useAnimationControls } from "motion/react";
import type { Category, MenuItem, OrderingOptions } from "@/lib/types";
import { pkr, SHOW_3D } from "@/lib/format";
import { cartCount, cartTotal, useCart } from "@/store/cart";
import { isCutout } from "@/components/media/ItemMedia";
import Hero from "./Hero";
import MenuCard from "./MenuCard";
import ItemDetail from "./ItemDetail";
import CartDrawer from "./CartDrawer";

const noopSubscribe = () => () => {};

interface Props {
  categories: Category[];
  items: MenuItem[];
  featuredIds: string[];
  tableToken: string | null;
  tableLabel: string | null;
  restaurantName: string;
  demo: boolean;
  ordering: OrderingOptions;
}

interface Flyer {
  id: number;
  img: string | null;
  from: DOMRect;
  to: DOMRect;
}

export default function MenuView({ categories, items, featuredIds, tableToken, tableLabel, restaurantName, demo, ordering }: Props) {
  const { lines, add, setQty, setTable, tableToken: savedToken } = useCart();
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  const [openItem, setOpenItem] = useState<MenuItem | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [only3d, setOnly3d] = useState(false);
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const [flyers, setFlyers] = useState<Flyer[]>([]);
  const cartBtn = useRef<HTMLButtonElement>(null);
  const cartControls = useAnimationControls();
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (tableToken) setTable(tableToken);
  }, [tableToken, setTable]);

  const activeToken = tableToken ?? (mounted ? savedToken : null);

  const featured = useMemo(() => {
    const byId = new Map(items.map((i) => [i.id, i]));
    const hasMedia = (i: MenuItem) => (SHOW_3D ? i.spin_frames.length > 1 : !!i.image_url);
    const picked = featuredIds.map((id) => byId.get(id)).filter((i): i is MenuItem => !!i && hasMedia(i));
    return picked.length ? picked : items.filter((i) => hasMedia(i) && i.is_available).slice(0, 4);
  }, [items, featuredIds]);

  const filtering = query.trim() !== "" || vegOnly || only3d;

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const visible = items.filter(
      (i) =>
        (!q || i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q)) &&
        (!vegOnly || i.is_veg) &&
        (!only3d || isCutout(i)),
    );
    const cats = [...categories, { id: "__other", name: "More", sort_order: 9999 }];
    return cats
      .map((c) => ({
        ...c,
        items: visible.filter((i) => (c.id === "__other" ? !categories.some((x) => x.id === i.category_id) : i.category_id === c.id)),
      }))
      .filter((s) => s.items.length > 0);
  }, [categories, items, query, vegOnly, only3d]);

  // Scroll-spy: highlight the category currently on screen
  useEffect(() => {
    const els = sections.map((s) => document.getElementById(`cat-${s.id}`)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setActiveCat(vis[0].target.id.replace("cat-", ""));
      },
      { rootMargin: "-140px 0px -55% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sections]);

  // Keep the active pill scrolled into view
  useEffect(() => {
    const pill = navRef.current?.querySelector<HTMLElement>(`[data-cat="${activeCat}"]`);
    pill?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [activeCat]);

  const count = mounted ? cartCount(lines) : 0;
  const total = mounted ? cartTotal(lines) : 0;
  const qtyOf = (id: string) => (mounted ? (lines.find((l) => l.itemId === id)?.quantity ?? 0) : 0);

  const addItem = useCallback(
    (item: MenuItem, from: DOMRect | null, qty = 1, note = "") => {
      const img = item.image_url ?? item.spin_frames[0] ?? null;
      add({ itemId: item.id, name: item.name, price: item.price, image: img }, qty, note);
      const to = cartBtn.current?.getBoundingClientRect();
      if (from && to) setFlyers((f) => [...f, { id: Date.now() + Math.random(), img, from, to }]);
      else cartControls.start({ scale: [1, 1.25, 1], transition: { duration: 0.4 } });
    },
    [add, cartControls],
  );

  function landed(id: number) {
    setFlyers((f) => f.filter((x) => x.id !== id));
    cartControls.start({ scale: [1, 1.3, 1], rotate: [0, -12, 8, 0], transition: { duration: 0.45 } });
  }

  function jump(id: string) {
    const el = document.getElementById(`cat-${id}`);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 130, behavior: "smooth" });
  }

  return (
    <div className="theme-dark grain relative min-h-dvh overflow-x-clip">
      {/* ambient background */}
      <div className="pointer-events-none fixed inset-0 -z-0">
        <div className="absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full bg-amber-500/10 blur-[120px]" />
        <div className="absolute -right-40 top-1/3 h-[480px] w-[480px] rounded-full bg-orange-600/10 blur-[120px]" />
      </div>

      <div className="relative z-10">
        {/* Header */}
        <header className="sticky top-0 z-30 border-b border-white/5 bg-stone-950/70 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-3 sm:px-8">
            <Link href="/" className="font-display text-xl font-semibold tracking-tight text-white">
              {restaurantName}
            </Link>
            {(tableLabel || activeToken) && (
              <span className="hidden rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300 sm:inline">
                ● {tableLabel ?? "Table linked"}
              </span>
            )}
            <div className="ml-auto flex items-center gap-2">
              {activeToken && <CallWaiter tableToken={activeToken} />}
              <motion.button
                ref={cartBtn}
                animate={cartControls}
                onClick={() => setCartOpen(true)}
                className="relative grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-white/5 text-white transition hover:bg-white/10"
                aria-label={`Open order, ${count} items`}
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 7h12l-1 12H7L6 7z" />
                  <path d="M9 7a3 3 0 0 1 6 0" />
                </svg>
                <AnimatePresence>
                  {count > 0 && (
                    <motion.span
                      key={count}
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      exit={{ scale: 0 }}
                      className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-orange-500 px-1 text-[11px] font-bold text-stone-950"
                    >
                      {count}
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>
            </div>
          </div>
        </header>

        {!filtering && <Hero items={featured} tableLabel={tableLabel} onAdd={(it, r) => addItem(it, r)} onOpen={setOpenItem} />}

        {/* Category nav + search + filters */}
        <div className="sticky top-[67px] z-20 border-y border-white/5 bg-stone-950/75 backdrop-blur-xl">
          <div className="mx-auto max-w-6xl space-y-3 px-5 py-3 sm:px-8">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" fill="none" stroke="currentColor" strokeWidth={2}>
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search biryani, cake, juice…"
                  className="h-11 w-full rounded-full border border-white/10 bg-white/5 pl-10 pr-4 text-sm text-white placeholder:text-white/35 outline-none transition focus:border-amber-300/50 focus:bg-white/10"
                />
              </div>
              <Toggle on={vegOnly} onClick={() => setVegOnly((v) => !v)} label="🌱" title="Vegetarian only" />
              {SHOW_3D && <Toggle on={only3d} onClick={() => setOnly3d((v) => !v)} label="360°" title="Only dishes with 360° / 3D view" />}
            </div>
            <nav ref={navRef} className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1">
              {sections.map((s) => (
                <button
                  key={s.id}
                  data-cat={s.id}
                  onClick={() => jump(s.id)}
                  className="relative shrink-0 rounded-full px-4 py-2 text-sm font-medium"
                >
                  {activeCat === s.id && (
                    <motion.span layoutId="cat-pill" className="absolute inset-0 rounded-full bg-white" transition={{ type: "spring", bounce: 0.2, duration: 0.45 }} />
                  )}
                  <span className={`relative transition-colors ${activeCat === s.id ? "text-stone-950" : "text-white/65 hover:text-white"}`}>
                    {s.name} <span className="opacity-50">{s.items.length}</span>
                  </span>
                </button>
              ))}
            </nav>
          </div>
        </div>

        <main className="mx-auto max-w-6xl px-5 pb-36 sm:px-8">
          {sections.length === 0 && (
            <div className="py-24 text-center text-white/50">
              <p className="text-5xl">🔍</p>
              <p className="mt-3">No dishes match. Try another search.</p>
            </div>
          )}

          {sections.map((s) => (
            <section key={s.id} id={`cat-${s.id}`} className="pt-10">
              <div className="mb-5 flex items-end justify-between">
                <h2 className="font-display text-3xl font-semibold tracking-tight text-white">{s.name}</h2>
                <span className="text-sm text-white/40">{s.items.length} dishes</span>
              </div>
              <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-3">
                {s.items.map((item) => (
                  <MenuCard
                    key={item.id}
                    item={item}
                    qty={qtyOf(item.id)}
                    onOpen={() => setOpenItem(item)}
                    onAdd={(r) => addItem(item, r)}
                    onQty={(q) => setQty(item.id, q)}
                  />
                ))}
              </div>
            </section>
          ))}

          <footer className="mt-20 flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-6 text-xs text-white/35">
            <span>
              © {restaurantName}
              {demo && " · demo menu"}
            </span>
            <span className="flex gap-4">
              <Link href="/games" className="hover:text-white/70">🎮 Games</Link>
              <Link href="/credits" className="hover:text-white/70">Media credits</Link>
              <Link href="/staff/login" className="hover:text-white/70">Staff</Link>
            </span>
          </footer>
        </main>
      </div>

      {/* Floating order bar */}
      <AnimatePresence>
        {count > 0 && !cartOpen && (
          <motion.div
            initial={{ y: 120, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 120, opacity: 0 }}
            transition={{ type: "spring", bounce: 0.25, duration: 0.5 }}
            className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <button
              onClick={() => setCartOpen(true)}
              className="mx-auto flex h-16 w-full max-w-md items-center justify-between rounded-full bg-gradient-to-r from-amber-300 to-orange-500 pl-6 pr-2 font-semibold text-stone-950 shadow-2xl shadow-orange-600/40 transition active:scale-[0.98]"
            >
              <span className="flex items-center gap-3">
                <span className="grid h-8 min-w-8 place-items-center rounded-full bg-stone-950 px-2 text-sm text-amber-300">{count}</span>
                View order
              </span>
              <span className="rounded-full bg-stone-950/90 px-5 py-3 text-amber-200">{pkr(total)}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Flying dish → cart */}
      {flyers.map((f) => (
        <motion.div
          key={f.id}
          className="pointer-events-none fixed left-0 top-0 z-[60] h-14 w-14 overflow-hidden rounded-full border-2 border-amber-300 bg-stone-900 shadow-xl shadow-amber-500/40"
          initial={{ x: f.from.left + f.from.width / 2 - 28, y: f.from.top + f.from.height / 2 - 28, scale: 1, opacity: 1 }}
          animate={{
            x: [f.from.left + f.from.width / 2 - 28, (f.from.left + f.to.left) / 2, f.to.left + f.to.width / 2 - 28],
            y: [f.from.top + f.from.height / 2 - 28, Math.min(f.from.top, f.to.top) - 80, f.to.top + f.to.height / 2 - 28],
            scale: [1, 1.15, 0.3],
            opacity: [1, 1, 0.6],
          }}
          transition={{ duration: 0.75, ease: "easeInOut" }}
          onAnimationComplete={() => landed(f.id)}
        >
          {f.img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={f.img} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="grid h-full place-items-center text-xl">🍽️</span>
          )}
        </motion.div>
      ))}

      <AnimatePresence>
        {openItem && (
          <ItemDetail
            key={openItem.id}
            item={openItem}
            onClose={() => setOpenItem(null)}
            onAdd={(qty, note, r) => {
              addItem(openItem, r, qty, note);
              setTimeout(() => setOpenItem(null), 250);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>{cartOpen && <CartDrawer tableToken={activeToken} demo={demo} ordering={ordering} onClose={() => setCartOpen(false)} />}</AnimatePresence>
    </div>
  );
}

/** "Call waiter" / "Bill please" from the table. */
function CallWaiter({ tableToken }: { tableToken: string }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  async function call(kind: "waiter" | "bill") {
    setOpen(false);
    const res = await fetch("/api/tables/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, tableToken }) });
    const data = await res.json().catch(() => ({}));
    setSent(res.ok ? (kind === "bill" ? "🧾 Bill is on its way" : "🔔 A waiter is coming") : (data.error ?? "Could not reach staff"));
    setTimeout(() => setSent(null), 5000);
  }
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-white/5 text-lg transition hover:bg-white/10"
        aria-label="Call a waiter or ask for the bill"
        aria-expanded={open}
      >
        🔔
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="absolute right-0 top-12 z-50 w-52 overflow-hidden rounded-2xl border border-white/10 bg-stone-900 p-1 shadow-2xl"
          >
            <button onClick={() => call("waiter")} className="block w-full rounded-xl px-4 py-3 text-left text-sm text-white hover:bg-white/10">
              🔔 Call a waiter
            </button>
            <button onClick={() => call("bill")} className="block w-full rounded-xl px-4 py-3 text-left text-sm text-white hover:bg-white/10">
              🧾 Bring the bill
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {sent && (
          <motion.p
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="absolute right-0 top-12 z-50 w-56 rounded-2xl bg-emerald-500 px-4 py-3 text-sm font-medium text-stone-950 shadow-2xl"
            role="status"
          >
            {sent}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

function Toggle({ on, onClick, label, title }: { on: boolean; onClick: () => void; label: string; title: string }) {
  return (
    <motion.button
      whileTap={{ scale: 0.9 }}
      onClick={onClick}
      title={title}
      aria-pressed={on}
      className={`h-11 shrink-0 rounded-full border px-4 text-sm font-semibold transition ${
        on ? "border-amber-300 bg-amber-300 text-stone-950" : "border-white/10 bg-white/5 text-white/70 hover:bg-white/10"
      }`}
    >
      {label}
    </motion.button>
  );
}
