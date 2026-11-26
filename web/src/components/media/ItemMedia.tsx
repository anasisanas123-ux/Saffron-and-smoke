"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { motion } from "motion/react";
import SpinViewer from "./SpinViewer";
import DishPlaceholder from "./DishPlaceholder";
import type { MenuItem } from "@/lib/types";
import { SHOW_3D } from "@/lib/format";

const ModelViewer = dynamic(() => import("./ModelViewer"), { ssr: false });

type Mode = "spin" | "model" | "photo";

export function isCutout(item: MenuItem) {
  if (!SHOW_3D) return false;
  return item.spin_frames.length > 1 || item.media_type === "model";
}

/** Shows whichever media an item has (360° spin, 3D model, photo) with an animated switcher. */
export default function ItemMedia({ item, className = "aspect-square" }: { item: MenuItem; className?: string }) {
  const modes: Mode[] = [];
  if (SHOW_3D && item.spin_frames.length > 1) modes.push("spin");
  if (SHOW_3D && item.model_url) modes.push("model");
  if (item.image_url && !isCutout(item)) modes.push("photo");
  if (modes.length === 0) modes.push("photo");

  const preferred: Mode = item.media_type === "model" ? "model" : item.media_type === "spin" ? "spin" : "photo";
  const [mode, setMode] = useState<Mode>(modes.includes(preferred) ? preferred : modes[0]);

  const labels: Record<Mode, string> = { spin: "360° spin", model: "3D · AR", photo: "Photo" };

  return (
    <div className="space-y-3">
      <div className={`relative w-full overflow-hidden rounded-3xl ${className}`}>
        {isCutout(item) && <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_55%,rgba(251,191,36,.28),rgba(251,146,60,.08)_45%,transparent_70%)]" />}
        {mode === "spin" && <SpinViewer frames={item.spin_frames} alt={item.name} className="h-full w-full" />}
        {mode === "model" && item.model_url && (
          <ModelViewer src={item.model_url} iosSrc={item.model_ios_url} poster={item.image_url} alt={item.name} className="h-full w-full" />
        )}
        {mode === "photo" &&
          (item.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.image_url} alt={item.name} className="h-full w-full object-cover" />
          ) : (
            <DishPlaceholder name={item.name} />
          ))}
      </div>

      {modes.length > 1 && (
        <div className="mx-auto flex w-fit gap-1 rounded-full border border-white/10 bg-white/5 p-1">
          {modes.map((m) => (
            <button key={m} onClick={() => setMode(m)} className="relative rounded-full px-4 py-1.5 text-sm font-medium">
              {mode === m && (
                <motion.span layoutId={`media-tab-${item.id}`} className="absolute inset-0 rounded-full bg-white" transition={{ type: "spring", bounce: 0.2, duration: 0.4 }} />
              )}
              <span className={`relative ${mode === m ? "text-stone-900" : "text-white/70"}`}>{labels[m]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
