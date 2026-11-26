import Link from "next/link";
import type { Kpi } from "@/lib/owner-analytics";

export const RANGES = [7, 30, 90] as const;

export function parseDays(v: string | undefined): number {
  const n = Number(v);
  return (RANGES as readonly number[]).includes(n) ? n : 30;
}

export function RangePicker({ days, base }: { days: number; base: string }) {
  return (
    <div className="inline-flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-stone-200" role="group" aria-label="Date range">
      {RANGES.map((r) => (
        <Link
          key={r}
          href={`${base}?days=${r}`}
          aria-current={r === days ? "true" : undefined}
          className={`rounded-lg px-3 py-1 text-sm font-medium ${r === days ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-100"}`}
        >
          {r} days
        </Link>
      ))}
    </div>
  );
}

export function Card({ title, sub, children, className = "" }: { title: string; sub?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 ${className}`}>
      <h2 className="font-semibold text-stone-900">{title}</h2>
      {sub && <p className="text-xs text-stone-500">{sub}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Stat tile: label · value · delta vs previous period (arrow + text, never color alone). */
export function StatTile({ label, kpi, format, upIsGood = true, days }: { label: string; kpi: Kpi; format: (v: number) => string; upIsGood?: boolean; days: number }) {
  const { value, previous } = kpi;
  let delta: React.ReactNode = <span className="text-stone-400">No data for previous {days} days</span>;
  if (previous > 0) {
    const pct = ((value - previous) / previous) * 100;
    const up = pct >= 0;
    const good = up === upIsGood;
    delta = (
      <span className={Math.abs(pct) < 0.5 ? "text-stone-500" : good ? "text-green-700" : "text-red-700"}>
        {up ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}% <span className="text-stone-500">vs previous {days} days</span>
      </span>
    );
  }
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200">
      <p className="text-sm text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">{format(value)}</p>
      <p className="mt-1 text-xs">{delta}</p>
    </div>
  );
}

export function Stars({ value, size = "text-base" }: { value: number; size?: string }) {
  const full = Math.round(value);
  return (
    <span className={`${size} tracking-tight`} aria-label={`${value.toFixed(1)} out of 5 stars`} title={`${value.toFixed(1)} / 5`}>
      <span className="text-amber-500">{"★".repeat(full)}</span>
      <span className="text-stone-300">{"★".repeat(5 - full)}</span>
    </span>
  );
}

export function DemoBanner() {
  return (
    <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
      <b>Demo data.</b> Supabase isn&apos;t connected, so these numbers are generated examples. Add your Supabase keys to see real sales and reviews.
    </p>
  );
}

export function ReviewsSetupBanner() {
  return (
    <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
      <b>Food reviews need a one-time database update.</b> Open Supabase → SQL Editor, paste <code>supabase/reviews.sql</code> and press Run.
    </p>
  );
}
