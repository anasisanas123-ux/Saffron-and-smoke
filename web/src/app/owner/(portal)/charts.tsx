"use client";

import { useState } from "react";

// Validated reference palette (dataviz skill): slot 1 blue, slot 2 orange.
export const SERIES_1 = "#2a78d6";
export const SERIES_2 = "#eb6834";

export interface Bar {
  label: string;
  value: number;
  tip: string; // full tooltip text, e.g. "Rs 42,300 · 31 orders"
}

/** Round the axis max up to a clean number (1, 2, 2.5, 5 × 10^n). */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function compact(v: number): string {
  if (v >= 10_000) return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(v);
  return v.toLocaleString("en");
}

/** Single-series column chart with hover tooltip and a table view. */
export function ColumnChart({ title, data, height = 180, labelEvery }: { title: string; data: Bar[]; height?: number; labelEvery?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const every = labelEvery ?? Math.max(1, Math.ceil(data.length / 8));
  const gap = data.length > 40 ? 1 : 2;

  return (
    <figure className="min-w-0">
      <figcaption className="sr-only">{title}</figcaption>
      <div className="flex gap-2">
        {/* y-axis */}
        <div className="relative w-10 shrink-0 text-right text-[11px] text-stone-500" style={{ height }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 tabular-nums leading-none" style={{ bottom: `${(t / max) * 100}%`, transform: "translateY(50%)" }}>
              {compact(t)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          {/* gridlines */}
          <div className="pointer-events-none absolute inset-0" style={{ height }}>
            {ticks.map((t) => (
              <div key={t} className={`absolute inset-x-0 border-t ${t === 0 ? "border-stone-300" : "border-stone-100"}`} style={{ bottom: `${(t / max) * 100}%` }} />
            ))}
          </div>
          {/* bars */}
          <div className="relative flex items-end" style={{ height, gap }} onMouseLeave={() => setHover(null)}>
            {data.map((d, i) => (
              <div
                key={i}
                className="relative flex h-full min-w-0 flex-1 items-end"
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                tabIndex={0}
                aria-label={`${d.label}: ${d.tip}`}
              >
                <div
                  className="w-full rounded-t-[4px] transition-opacity"
                  style={{
                    height: `${(d.value / max) * 100}%`,
                    minHeight: d.value > 0 ? 2 : 0,
                    background: SERIES_1,
                    opacity: hover === null || hover === i ? 1 : 0.45,
                  }}
                />
                {hover === i && (
                  <div
                    className={`pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs text-white shadow-lg ${
                      i < data.length / 4 ? "left-0" : i > (data.length * 3) / 4 ? "right-0" : "left-1/2 -translate-x-1/2"
                    }`}
                    style={{ bottom: `${(d.value / max) * 100}%` }}
                  >
                    <div className="font-semibold">{d.label}</div>
                    <div className="text-white/80">{d.tip}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
          {/* x labels */}
          <div className="mt-1 flex text-[11px] text-stone-500" style={{ gap }}>
            {data.map((d, i) => (
              <span key={i} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center">
                {i % every === 0 ? d.label : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-2 text-xs text-stone-500">
        <summary className="cursor-pointer select-none">Show as table</summary>
        <table className="mt-2 w-full max-w-sm">
          <tbody>
            {data.map((d, i) => (
              <tr key={i} className="border-t border-stone-100">
                <td className="py-1 pr-4">{d.label}</td>
                <td className="py-1 text-right tabular-nums text-stone-700">{d.tip}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
