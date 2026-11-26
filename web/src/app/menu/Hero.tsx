"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { MenuItem } from "@/lib/types";
import { pkr, SHOW_3D } from "@/lib/format";
import SpinViewer from "@/components/media/SpinViewer";

/** Featured dishes carousel with a big draggable 360° view. */
export default function Hero({
  items,
  tableLabel,
  onAdd,
  onOpen,
}: {
  items: MenuItem[];
  tableLabel: string | null;
  onAdd: (item: MenuItem, from: DOMRect) => void;
  onOpen: (item: MenuItem) => void;
}) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const item = items[i];

  useEffect(() => {
    if (paused || items.length < 2) return;
    const t = setTimeout(() => setI((x) => (x + 1) % items.length), 7000);
    return () => clearTimeout(t);
  }, [i, paused, items.length]);

  if (!item) return null;

  return (
    <section className="relative overflow-hidden px-5 pb-6 pt-4 sm:px-8">
      <div className="mx-auto grid max-w-6xl items-center gap-2 md:grid-cols-[1.05fr_1fr] md:gap-8">
        <div className="order-2 md:order-1">
          <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-300/25 bg-amber-300/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-amber-200">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
            {tableLabel ? `Welcome to ${tableLabel}` : SHOW_3D ? "Chef's picks · in 360°" : "Chef's picks"}
          </motion.p>

          <AnimatePresence mode="wait">
            <motion.div key={item.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.4 }}>
              <h1 className="font-display text-[2.6rem] font-semibold leading-[1.02] tracking-tight text-white sm:text-6xl">{item.name}</h1>
              <p className="mt-4 max-w-md text-base leading-relaxed text-white/60">{item.description}</p>
              <p className="mt-4 text-2xl font-semibold text-amber-300">{pkr(item.price)}</p>
            </motion.div>
          </AnimatePresence>

          <div className="mt-6 flex flex-wrap gap-3">
            <button className="btn-primary" onClick={(e) => onAdd(item, e.currentTarget.getBoundingClientRect())}>
              Add to order
            </button>
            <button className="btn-ghost" onClick={() => onOpen(item)}>
              {SHOW_3D && item.model_url ? "Explore in 3D" : "View details"}
            </button>
          </div>

          {items.length > 1 && (
            <div className="mt-8 flex items-center gap-3">
              {items.map((it, idx) => (
                <button
                  key={it.id}
                  onClick={() => {
                    setI(idx);
                    setPaused(true);
                  }}
                  aria-label={`Show ${it.name}`}
                  className={`group relative h-14 w-14 overflow-hidden rounded-2xl border transition ${idx === i ? "border-amber-300/70 bg-amber-300/10" : "border-white/10 bg-white/5 opacity-60 hover:opacity-100"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={it.image_url ?? it.spin_frames[0]} alt="" className={`h-full w-full ${SHOW_3D ? "object-contain p-1" : "object-cover"}`} />
                  {idx === i && !paused && (
                    <motion.span key={i} className="absolute bottom-0 left-0 h-0.5 bg-amber-300" initial={{ width: 0 }} animate={{ width: "100%" }} transition={{ duration: 7, ease: "linear" }} />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative order-1 md:order-2" onPointerDown={() => setPaused(true)}>
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-[85%] w-[85%] -translate-x-1/2 -translate-y-1/2 animate-[glow_6s_ease-in-out_infinite] rounded-full bg-[radial-gradient(circle,rgba(251,191,36,.35),rgba(249,115,22,.12)_45%,transparent_70%)] blur-2xl" />
          <div className="pointer-events-none absolute bottom-[8%] left-1/2 h-8 w-[55%] -translate-x-1/2 rounded-[100%] bg-black/60 blur-xl" />
          <AnimatePresence mode="wait">
            <motion.div
              key={item.id}
              initial={{ opacity: 0, scale: 0.85, rotate: -8 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 0.9, rotate: 8 }}
              transition={{ type: "spring", bounce: 0.25, duration: 0.7 }}
              className={`relative mx-auto w-full max-w-[520px] ${SHOW_3D ? "aspect-square" : "aspect-[4/3]"}`}
            >
              {SHOW_3D ? (
                <SpinViewer frames={item.spin_frames} alt={item.name} className="h-full w-full" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.image_url ?? ""} alt={item.name} className="h-full w-full rounded-[32px] border border-white/10 object-cover shadow-2xl shadow-black/50" />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
