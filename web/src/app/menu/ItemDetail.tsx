"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import type { MenuItem } from "@/lib/types";
import { pkr, SHOW_3D } from "@/lib/format";
import ItemMedia from "@/components/media/ItemMedia";

export default function ItemDetail({
  item,
  onClose,
  onAdd,
}: {
  item: MenuItem;
  onClose: () => void;
  onAdd: (qty: number, note: string, from: DOMRect) => void;
}) {
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);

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

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={item.name}>
      <motion.div className="absolute inset-0 bg-black/70 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />

      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", bounce: 0.12, duration: 0.55 }}
        className="theme-dark relative max-h-[94dvh] w-full max-w-5xl overflow-y-auto rounded-t-[32px] border border-white/10 bg-stone-900/95 shadow-2xl sm:rounded-[32px]"
      >
        <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 z-20 grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-black/40 text-white backdrop-blur transition hover:bg-white/15">
          ✕
        </button>
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-white/20 sm:hidden" />

        <div className="grid gap-6 p-5 sm:p-8 md:grid-cols-[1.1fr_1fr] md:items-center">
          <motion.div layoutId={`media-${item.id}`}>
            <ItemMedia item={item} className={SHOW_3D ? "aspect-square" : "aspect-[4/3] md:aspect-square"} />
          </motion.div>

          <div className="space-y-5">
            <div>
              <div className="mb-3 flex flex-wrap gap-2 text-xs font-medium">
                {item.is_veg && <span className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1 text-emerald-300">🌱 Vegetarian</span>}
                {item.spicy_level > 0 && <span className="rounded-full border border-red-400/40 bg-red-400/10 px-3 py-1 text-red-300">{"🌶️".repeat(item.spicy_level)} Spicy</span>}
                {SHOW_3D && item.spin_frames.length > 1 && <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white/80">360° view</span>}
                {SHOW_3D && item.model_url && <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white/80">3D · AR ready</span>}
              </div>
              <h2 className="font-display text-4xl font-semibold leading-tight text-white">{item.name}</h2>
              <p className="mt-3 leading-relaxed text-white/60">{item.description}</p>
            </div>

            {showNote ? (
              <textarea
                autoFocus
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={200}
                rows={2}
                placeholder="e.g. less spicy, no onions"
                className="w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder:text-white/35 outline-none focus:border-amber-300/60"
              />
            ) : (
              <button onClick={() => setShowNote(true)} className="text-sm font-medium text-amber-300 hover:underline">
                + Add cooking instructions
              </button>
            )}

            <div className="flex items-center gap-3">
              <div className="flex h-14 items-center rounded-full border border-white/15 bg-white/5">
                <button onClick={() => setQty((q) => Math.max(1, q - 1))} className="h-14 w-12 text-2xl text-white/80" aria-label="Less">−</button>
                <motion.span key={qty} initial={{ scale: 1.4 }} animate={{ scale: 1 }} className="w-6 text-center text-lg font-bold tabular-nums">
                  {qty}
                </motion.span>
                <button onClick={() => setQty((q) => Math.min(50, q + 1))} className="h-14 w-12 text-2xl text-white/80" aria-label="More">+</button>
              </div>
              <motion.button
                whileTap={{ scale: 0.97 }}
                disabled={!item.is_available}
                onClick={(e) => onAdd(qty, note.trim(), e.currentTarget.getBoundingClientRect())}
                className="btn-primary h-14 flex-1 text-base"
              >
                {item.is_available ? (
                  <>
                    Add {qty > 1 ? `${qty} ` : ""}to order <span className="opacity-60">·</span> {pkr(item.price * qty)}
                  </>
                ) : (
                  "Sold out"
                )}
              </motion.button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
