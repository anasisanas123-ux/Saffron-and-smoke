"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { RestaurantTable } from "@/lib/types";

interface Props {
  tables: RestaurantTable[];
  qrs: Record<string, { url: string; svg: string }>;
  restaurantName: string;
}

type Editable = Pick<RestaurantTable, "code" | "label" | "seats" | "shape" | "pos_x" | "pos_y">;

export default function TablesAdmin({ tables, qrs, restaurantName }: Props) {
  const supabase = createClient();
  const router = useRouter();
  const [edits, setEdits] = useState<Record<string, Partial<Editable>>>({});
  const [error, setError] = useState<string | null>(null);
  const [newTable, setNewTable] = useState<Editable>({ code: "", label: "", seats: 4, shape: "square", pos_x: 50, pos_y: 50 });

  const val = <K extends keyof Editable>(t: RestaurantTable, k: K): Editable[K] => (edits[t.id]?.[k] ?? t[k]) as Editable[K];
  const setVal = (t: RestaurantTable, k: keyof Editable, v: string | number) => setEdits((e) => ({ ...e, [t.id]: { ...e[t.id], [k]: v } }));

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    setError(null);
    const { error } = await p;
    if (error) setError(error.message);
    else router.refresh();
    return !error;
  }

  async function saveRow(t: RestaurantTable) {
    if (await run(supabase.from("restaurant_tables").update(edits[t.id]).eq("id", t.id))) {
      setEdits(({ [t.id]: _drop, ...rest }) => (void _drop, rest));
    }
  }

  async function addTable() {
    if (!newTable.code.trim()) return setError("Code is required (e.g. T6)");
    const row = { ...newTable, code: newTable.code.trim().toUpperCase(), label: newTable.label.trim() || `Table ${newTable.code.trim().replace(/^T/i, "")}` };
    if (await run(supabase.from("restaurant_tables").insert(row))) {
      setNewTable({ code: "", label: "", seats: 4, shape: "square", pos_x: 50, pos_y: 50 });
    }
  }

  async function regenerate(t: RestaurantTable) {
    if (!confirm(`Generate a new QR for ${t.label}? The old printed QR will stop working.`)) return;
    const token = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(16).padStart(2, "0")).join("");
    await run(supabase.from("restaurant_tables").update({ qr_token: token }).eq("id", t.id));
  }

  async function remove(t: RestaurantTable) {
    if (!confirm(`Delete ${t.label}?`)) return;
    await run(supabase.from("restaurant_tables").delete().eq("id", t.id));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <h1 className="text-2xl font-bold text-stone-900">Tables & QR codes</h1>
        <button onClick={() => window.print()} className="rounded-xl bg-stone-900 px-4 py-2 font-semibold text-white">
          🖨️ Print QR cards
        </button>
      </div>

      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 print:hidden">{error}</p>}

      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm print:hidden">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-stone-50 text-left text-stone-500">
            <tr>
              <th className="p-2">Code (camera)</th>
              <th className="p-2">Label</th>
              <th className="p-2">Seats</th>
              <th className="p-2">Shape</th>
              <th className="p-2">Map X %</th>
              <th className="p-2">Map Y %</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {tables.map((t) => (
              <tr key={t.id}>
                <td className="p-2"><input className="input w-20" value={val(t, "code")} onChange={(e) => setVal(t, "code", e.target.value.toUpperCase())} /></td>
                <td className="p-2"><input className="input" value={val(t, "label")} onChange={(e) => setVal(t, "label", e.target.value)} /></td>
                <td className="p-2"><input className="input w-16" type="number" min={1} value={val(t, "seats")} onChange={(e) => setVal(t, "seats", Number(e.target.value))} /></td>
                <td className="p-2">
                  <select className="input" value={val(t, "shape")} onChange={(e) => setVal(t, "shape", e.target.value)}>
                    <option value="square">Square</option>
                    <option value="round">Round</option>
                    <option value="long">Long</option>
                  </select>
                </td>
                <td className="p-2"><input className="input w-20" type="number" min={0} max={100} value={val(t, "pos_x")} onChange={(e) => setVal(t, "pos_x", Number(e.target.value))} /></td>
                <td className="p-2"><input className="input w-20" type="number" min={0} max={100} value={val(t, "pos_y")} onChange={(e) => setVal(t, "pos_y", Number(e.target.value))} /></td>
                <td className="space-x-2 whitespace-nowrap p-2 text-right">
                  {edits[t.id] && <button onClick={() => saveRow(t)} className="rounded-lg bg-amber-600 px-3 py-1 font-semibold text-white">Save</button>}
                  <button onClick={() => regenerate(t)} className="text-stone-500 hover:text-stone-900" title="New QR token">↻ QR</button>
                  <button onClick={() => remove(t)} className="text-stone-400 hover:text-red-700">Delete</button>
                </td>
              </tr>
            ))}
            <tr className="bg-amber-50/50">
              <td className="p-2"><input className="input w-20" placeholder="T6" value={newTable.code} onChange={(e) => setNewTable({ ...newTable, code: e.target.value.toUpperCase() })} /></td>
              <td className="p-2"><input className="input" placeholder="Table 6" value={newTable.label} onChange={(e) => setNewTable({ ...newTable, label: e.target.value })} /></td>
              <td className="p-2"><input className="input w-16" type="number" min={1} value={newTable.seats} onChange={(e) => setNewTable({ ...newTable, seats: Number(e.target.value) })} /></td>
              <td className="p-2">
                <select className="input" value={newTable.shape} onChange={(e) => setNewTable({ ...newTable, shape: e.target.value as Editable["shape"] })}>
                  <option value="square">Square</option>
                  <option value="round">Round</option>
                  <option value="long">Long</option>
                </select>
              </td>
              <td className="p-2"><input className="input w-20" type="number" value={newTable.pos_x} onChange={(e) => setNewTable({ ...newTable, pos_x: Number(e.target.value) })} /></td>
              <td className="p-2"><input className="input w-20" type="number" value={newTable.pos_y} onChange={(e) => setNewTable({ ...newTable, pos_y: Number(e.target.value) })} /></td>
              <td className="p-2 text-right"><button onClick={addTable} className="rounded-lg bg-stone-900 px-3 py-1 font-semibold text-white">+ Add</button></td>
            </tr>
          </tbody>
        </table>
      </div>

      <p className="text-sm text-stone-500 print:hidden">
        The <b>Code</b> must match the table code in the camera service&apos;s <code>config.yaml</code>. Map X/Y place the table on the Floor view (0–100%).
      </p>

      {/* Printable QR cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-3 print:gap-6">
        {tables.map((t) => (
          <div key={t.id} className="break-inside-avoid rounded-2xl border-2 border-stone-900 bg-white p-4 text-center">
            <p className="text-sm font-semibold uppercase tracking-wider text-stone-500">{restaurantName}</p>
            <p className="text-2xl font-black text-stone-900">{t.label}</p>
            <div className="mx-auto my-2 w-40 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: qrs[t.id]?.svg ?? "" }} />
            <p className="text-sm font-semibold">Scan to see the menu, order & pay</p>
            <a href={qrs[t.id]?.url} target="_blank" className="mt-1 block break-all text-[10px] text-stone-400 print:hidden">
              {qrs[t.id]?.url}
            </a>
          </div>
        ))}
      </div>
    </div>
  );
}
