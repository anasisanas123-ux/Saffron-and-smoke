"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { MenuItem } from "@/lib/types";
import SpinViewer from "@/components/media/SpinViewer";
import { SHOW_3D } from "@/lib/format";

export default function LandingHero({ items }: { items: MenuItem[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || items.length < 2) return;
    const t = setTimeout(() => setI((x) => (x + 1) % items.length), 6000);
    return () => clearTimeout(t);
  }, [i, paused, items.length]);

  const item = items[i];

  return (
    <section className="grid flex-1 items-center gap-8 py-6 md:grid-cols-2">
      <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}>
        <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-amber-300/25 bg-amber-300/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-amber-200">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" /> {SHOW_3D ? "Menu in 360°" : "Order from your table"}
        </p>
        <h1 className="font-display text-5xl font-semibold leading-[0.98] tracking-tight sm:text-7xl">
          Taste it with
          <br />
          <span className="bg-gradient-to-r from-amber-200 via-amber-400 to-orange-500 bg-clip-text italic text-transparent">your eyes first.</span>
        </h1>
        <p className="mt-6 max-w-md text-lg leading-relaxed text-white/60">
          {SHOW_3D
            ? "Spin every dish, see it on your table in AR, and order in a few taps — no waiting for the waiter."
            : "Browse the menu, order in a few taps, and track your food live — dine in, takeaway or delivery."}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/menu" className="btn-primary h-14 px-8 text-base">
            Explore the menu →
          </Link>
        </div>
        {item && (
          <AnimatePresence mode="wait">
            <motion.p key={item.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-8 text-sm text-white/40">
              {SHOW_3D ? "Now spinning" : "Chef's pick"}: <span className="text-white/80">{item.name}</span>
            </motion.p>
          </AnimatePresence>
        )}
      </motion.div>

      {item && (
        <div className="relative" onPointerDown={() => setPaused(true)}>
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-[90%] w-[90%] -translate-x-1/2 -translate-y-1/2 animate-[glow_6s_ease-in-out_infinite] rounded-full bg-[radial-gradient(circle,rgba(251,191,36,.35),rgba(249,115,22,.12)_45%,transparent_70%)] blur-2xl" />
          <AnimatePresence mode="wait">
            <motion.div
              key={item.id}
              initial={{ opacity: 0, scale: 0.8, rotate: -10 }}
              animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 0.9, rotate: 10 }}
              transition={{ type: "spring", bounce: 0.25, duration: 0.8 }}
              className={`relative mx-auto w-full max-w-[560px] ${SHOW_3D ? "aspect-square" : "aspect-[4/3]"}`}
            >
              {SHOW_3D ? (
                <SpinViewer frames={item.spin_frames} alt={item.name} className="h-full w-full" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.image_url ?? ""} alt={item.name} className="h-full w-full rounded-[32px] border border-white/10 object-cover shadow-2xl shadow-black/50" />
              )}
            </motion.div>
          </AnimatePresence>
          <div className="mt-2 flex justify-center gap-2">
            {items.map((it, idx) => (
              <button
                key={it.id}
                aria-label={`Show ${it.name}`}
                onClick={() => {
                  setI(idx);
                  setPaused(true);
                }}
                className={`h-2 rounded-full transition-all ${idx === i ? "w-8 bg-amber-300" : "w-2 bg-white/25 hover:bg-white/50"}`}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
