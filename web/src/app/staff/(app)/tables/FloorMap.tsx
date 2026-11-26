"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { RestaurantTable, TableStatus } from "@/lib/types";
import { timeAgo } from "@/lib/format";

const STYLE: Record<TableStatus, { label: string; cls: string; dot: string }> = {
  free: { label: "Free", cls: "bg-green-100 border-green-500 text-green-900", dot: "bg-green-500" },
  occupied: { label: "Occupied", cls: "bg-red-100 border-red-500 text-red-900", dot: "bg-red-500" },
  needs_cleaning: { label: "Needs cleaning", cls: "bg-orange-100 border-orange-500 text-orange-900", dot: "bg-orange-500" },
  reserved: { label: "Reserved", cls: "bg-blue-100 border-blue-500 text-blue-900", dot: "bg-blue-500" },
};

const CAMERA_STALE_MS = 2 * 60 * 1000;

export default function FloorMap() {
  const supabase = createClient();
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [selected, setSelected] = useState<RestaurantTable | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [requests, setRequests] = useState<Record<string, string[]>>({}); // table id → open request kinds

  const load = useCallback(async () => {
    const [{ data }, req] = await Promise.all([
      supabase.from("restaurant_tables").select("*").order("code"),
      supabase.from("table_requests").select("table_id, kind").eq("status", "open"),
    ]);
    setTables((data ?? []) as RestaurantTable[]);
    const map: Record<string, string[]> = {};
    for (const r of (req.data ?? []) as { table_id: string; kind: string }[]) (map[r.table_id] ??= []).push(r.kind);
    setRequests(map);
  }, [supabase]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const channel = supabase
      .channel("floor-tables")
      .on("postgres_changes", { event: "*", schema: "public", table: "restaurant_tables" }, (payload: { eventType: string; new: unknown }) => {
        if (payload.eventType === "UPDATE") {
          const row = payload.new as RestaurantTable;
          setTables((ts) => ts.map((t) => (t.id === row.id ? row : t)));
        } else load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "table_requests" }, () => load())
      .subscribe();
    const clock = setInterval(() => setNow(Date.now()), 20000);
    return () => {
      clearTimeout(first);
      supabase.removeChannel(channel);
      clearInterval(clock);
    };
  }, [supabase, load]);

  async function setStatus(t: RestaurantTable, status: TableStatus) {
    await supabase
      .from("restaurant_tables")
      .update({ status, status_source: "manual", status_updated_at: new Date().toISOString() })
      .eq("id", t.id);
    setSelected(null);
    load();
  }

  const counts = tables.reduce<Record<string, number>>((acc, t) => ({ ...acc, [t.status]: (acc[t.status] ?? 0) + 1 }), {});
  const cameraOnline = (t: RestaurantTable) => t.camera_last_seen && now - new Date(t.camera_last_seen).getTime() < CAMERA_STALE_MS;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold text-stone-900">Floor</h1>
        {(Object.keys(STYLE) as TableStatus[]).map((s) => (
          <span key={s} className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-sm shadow-sm">
            <span className={`h-2.5 w-2.5 rounded-full ${STYLE[s].dot}`} />
            {STYLE[s].label}: <b>{counts[s] ?? 0}</b>
          </span>
        ))}
      </div>

      {/* Floor plan: positions come from Tables & QR admin (pos_x / pos_y in %) */}
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-3xl border border-stone-200 bg-[radial-gradient(circle,#e7e5e4_1px,transparent_1px)] [background-size:24px_24px] bg-white">
        {tables.map((t) => {
          const s = STYLE[t.status];
          const shape = t.shape === "round" ? "rounded-full aspect-square w-[11%]" : t.shape === "long" ? "rounded-xl w-[20%] aspect-[2/1]" : "rounded-xl aspect-square w-[11%]";
          return (
            <button
              key={t.id}
              onClick={() => setSelected(t)}
              style={{ left: `${t.pos_x}%`, top: `${t.pos_y}%` }}
              className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center border-2 p-1 text-center shadow-sm transition hover:scale-105 ${shape} ${s.cls}`}
            >
              <span className="text-sm font-bold leading-tight sm:text-base">{t.code}</span>
              <span className="hidden text-[10px] leading-tight sm:block">
                {t.status === "occupied" && t.people_count > 0 ? `${t.people_count} 👤` : s.label}
              </span>
              {requests[t.id] && (
                <span className="absolute -left-2 -top-3 flex gap-0.5 text-lg drop-shadow" title="Open requests">
                  {requests[t.id].includes("waiter") && <span className="animate-bounce">🔔</span>}
                  {requests[t.id].includes("bill") && <span className="animate-bounce">🧾</span>}
                  {requests[t.id].includes("bad_review") && <span>⚠️</span>}
                </span>
              )}
              <span
                title={cameraOnline(t) ? "Camera online" : "No camera data"}
                className={`absolute right-1 top-1 h-2 w-2 rounded-full ${cameraOnline(t) ? "bg-emerald-500" : "bg-stone-300"}`}
              />
            </button>
          );
        })}
        {tables.length === 0 && (
          <p className="absolute inset-0 flex items-center justify-center text-stone-500">No tables yet — add them in “Tables & QR”.</p>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {tables.map((t) => (
          <button key={t.id} onClick={() => setSelected(t)} className="flex items-center gap-3 rounded-xl bg-white p-3 text-left shadow-sm">
            <span className={`h-3 w-3 shrink-0 rounded-full ${STYLE[t.status].dot}`} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">
                {t.label} <span className="text-xs font-normal text-stone-500">({t.seats} seats)</span>
              </span>
              <span className="block text-xs text-stone-500">
                {STYLE[t.status].label} · {timeAgo(t.status_updated_at)} · {t.status_source === "camera" ? "📷 camera" : "✋ manual"}
              </span>
            </span>
          </button>
        ))}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setSelected(null)}>
          <div className="w-full max-w-sm space-y-3 rounded-3xl bg-white p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold">{selected.label}</h2>
              <Link href={`/staff/bill/${selected.id}`} className="rounded-xl bg-stone-900 px-3 py-2 text-sm font-semibold text-white">
                🧾 Bill & split
              </Link>
            </div>
            <p className="text-sm text-stone-500">
              Currently <b>{STYLE[selected.status].label}</b>. Set manually (the camera will update it again when it sees a change):
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(STYLE) as TableStatus[]).map((s) => (
                <button key={s} onClick={() => setStatus(selected, s)} className={`rounded-xl border-2 py-3 font-semibold ${STYLE[s].cls}`}>
                  {STYLE[s].label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
