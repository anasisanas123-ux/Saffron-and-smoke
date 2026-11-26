"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import DishPlaceholder from "@/components/media/DishPlaceholder";
import type { MenuItem } from "@/lib/types";
import { pkr, SHOW_3D } from "@/lib/format";
import HoverSpin from "@/components/media/HoverSpin";
import { isCutout } from "@/components/media/ItemMedia";

interface Props {
  item: MenuItem;
  qty: number;
  onOpen: () => void;
  onAdd: (from: DOMRect) => void;
  onQty: (q: number) => void;
}

export default function MenuCard({ item, qty, onOpen, onAdd, onQty }: Props) {
  const [broken, setBroken] = useState(false);
  const cutout = isCutout(item);
  const cover = item.image_url ?? (SHOW_3D ? item.spin_frames[0] : null) ?? null;

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ type: "spring", bounce: 0.15, duration: 0.6 }}
      className={`group relative flex flex-col overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.035] transition-colors hover:border-amber-300/30 hover:bg-white/[0.06] ${
        item.is_available ? "" : "opacity-50"
      }`}
    >
      <button onClick={onOpen} className="block w-full text-left" aria-label={`Open ${item.name}`}>
        <motion.div layoutId={`media-${item.id}`} className="relative aspect-[4/3] overflow-hidden">
          {cutout && cover ? (
            <>
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_60%,rgba(251,191,36,.22),rgba(249,115,22,.06)_45%,transparent_70%)] transition-opacity duration-500 group-hover:opacity-100 sm:opacity-70" />
              <HoverSpin cover={cover} frames={item.spin_frames} alt={item.name} className="relative h-full w-full p-3 transition-transform duration-500 group-hover:scale-[1.06]" />
            </>
          ) : cover && !broken ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={cover}
                alt={item.name}
                loading="lazy"
                onError={() => setBroken(true)}
                className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.06]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-stone-950/70 via-transparent to-transparent" />
            </>
          ) : (
            <DishPlaceholder name={item.name} className="transition-transform duration-700 group-hover:scale-[1.04]" />
          )}

          <div className="absolute left-3 top-3 flex gap-1.5">
            {SHOW_3D && item.spin_frames.length > 1 && <Badge>360°</Badge>}
            {SHOW_3D && item.model_url && <Badge>3D · AR</Badge>}
          </div>
          <div className="absolute right-3 top-3 flex gap-1.5">
            {item.is_veg && <span title="Vegetarian" className="grid h-6 w-6 place-items-center rounded-md border border-emerald-400/60 bg-black/40 backdrop-blur"><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /></span>}
            {item.spicy_level > 0 && <span title="Spicy" className="rounded-md bg-black/40 px-1.5 py-0.5 text-xs backdrop-blur">{"🌶️".repeat(item.spicy_level)}</span>}
          </div>
          {!item.is_available && (
            <div className="absolute inset-0 grid place-items-center bg-black/50 text-sm font-semibold uppercase tracking-widest">Sold out</div>
          )}
        </motion.div>

        <div className="px-4 pt-3">
          <h3 className="font-display text-lg font-semibold leading-snug text-white">{item.name}</h3>
          <p className="mt-1 line-clamp-2 text-sm text-white/55">{item.description}</p>
        </div>
      </button>

      <div className="mt-auto flex items-center justify-between px-4 pb-4 pt-3">
        <span className="text-base font-semibold text-amber-300">{pkr(item.price)}</span>
        <AnimatePresence mode="popLayout" initial={false}>
          {qty === 0 ? (
            <motion.button
              key="add"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              whileTap={{ scale: 0.85 }}
              disabled={!item.is_available}
              onClick={(e) => onAdd((e.currentTarget as HTMLElement).getBoundingClientRect())}
              className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-orange-500 text-2xl font-light leading-none text-stone-950 shadow-lg shadow-orange-500/30 disabled:from-stone-600 disabled:to-stone-700"
              aria-label={`Add ${item.name}`}
            >
              +
            </motion.button>
          ) : (
            <motion.div
              key="stepper"
              initial={{ width: 40, opacity: 0 }}
              animate={{ width: 112, opacity: 1 }}
              exit={{ width: 40, opacity: 0 }}
              className="flex h-10 items-center justify-between overflow-hidden rounded-full bg-white text-stone-950"
            >
              <button onClick={() => onQty(qty - 1)} className="h-10 w-10 text-xl" aria-label="Remove one">−</button>
              <motion.span key={qty} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="font-bold tabular-nums">
                {qty}
              </motion.span>
              <button onClick={(e) => onAdd((e.currentTarget as HTMLElement).getBoundingClientRect())} className="h-10 w-10 text-xl" aria-label="Add one">+</button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.article>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-white backdrop-blur">
      {children}
    </span>
  );
}
