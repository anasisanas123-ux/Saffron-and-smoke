"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { TableRequest } from "@/lib/types";
import { timeAgo } from "@/lib/format";
import { beep } from "@/lib/beep";

const KIND = {
  waiter: { icon: "🔔", text: "is calling a waiter", cls: "bg-amber-100 text-amber-950 ring-amber-300" },
  bill: { icon: "🧾", text: "wants the bill", cls: "bg-blue-100 text-blue-950 ring-blue-300" },
  bad_review: { icon: "⚠️", text: "left a low rating", cls: "bg-red-100 text-red-950 ring-red-300" },
} as const;

/** Live bar under the staff header: waiter calls, bill requests and unhappy-guest alerts. */
export default function StaffAlerts() {
  const supabase = createClient();
  const [list, setList] = useState<TableRequest[]>([]);
  const [, setTick] = useState(0);
  const known = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("table_requests")
      .select("*, restaurant_tables(code, label)")
      .eq("status", "open")
      .gte("created_at", new Date(Date.now() - 12 * 3_600_000).toISOString())
      .order("created_at");
    if (error) return; // upgrade_v2.sql not run yet
    const rows = (data ?? []) as TableRequest[];
    if (known.current && rows.some((r) => !known.current!.has(r.id))) beep(660, 3);
    known.current = new Set(rows.map((r) => r.id));
    setList(rows);
  }, [supabase]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const channel = supabase
      .channel("staff-requests")
      .on("postgres_changes", { event: "*", schema: "public", table: "table_requests" }, () => load())
      .subscribe();
    const poll = setInterval(load, 30_000);
    const clock = setInterval(() => setTick((t) => t + 1), 20_000);
    return () => {
      clearTimeout(first);
      supabase.removeChannel(channel);
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [supabase, load]);

  async function done(id: string) {
    setList((l) => l.filter((r) => r.id !== id));
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from("table_requests").update({ status: "done", resolved_at: new Date().toISOString(), resolved_by: user?.id ?? null }).eq("id", id);
  }

  if (list.length === 0) return null;
  return (
    <div className="border-b border-stone-200 bg-white/95 print:hidden" role="status" aria-live="polite">
      <ul className="mx-auto flex max-w-7xl flex-wrap gap-2 px-4 py-2">
        {list.map((r) => {
          const k = KIND[r.kind];
          return (
            <li key={r.id} className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm ring-1 ${k.cls} ${r.kind !== "bad_review" ? "animate-[pulse_2s_ease-in-out_3]" : ""}`}>
              <span>
                {k.icon} <b>{r.restaurant_tables?.label ?? "A table"}</b> {k.text}
                {r.message && <span className="opacity-80"> · {r.message}</span>}
                <span className="opacity-60"> · {timeAgo(r.created_at)}</span>
              </span>
              {r.kind === "bill" && r.table_id && (
                <Link href={`/staff/bill/${r.table_id}`} className="rounded-lg bg-white/70 px-2 py-0.5 font-semibold hover:bg-white">
                  Open bill
                </Link>
              )}
              <button onClick={() => done(r.id)} className="rounded-lg bg-white/70 px-2 py-0.5 font-semibold hover:bg-white">
                ✓ Done
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
