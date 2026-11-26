"use client";

import { useMemo, useState } from "react";
import { pkr } from "@/lib/format";
import type { Slip } from "@/lib/print";

export interface BillLine {
  key: string;
  name: string;
  unit_price: number;
  quantity: number;
}

/** Splits `amount` into `n` whole-rupee parts that add up exactly (remainder goes to the first people). */
function splitEven(amount: number, n: number): number[] {
  const base = Math.floor(amount / n);
  return Array.from({ length: n }, (_, i) => base + (i < amount - base * n ? 1 : 0));
}

/**
 * Split-bill calculator used by staff (counter) and customers (order page).
 * Equal: everyone pays the same. By item: tap each dish to say who had it.
 * Tax/delivery/other charges are shared in proportion to what each person ate.
 */
export default function SplitBill({
  lines,
  total,
  onPrint,
}: {
  lines: BillLine[];
  total: number; // grand total incl. tax / delivery
  onPrint?: (slips: Slip[]) => void;
}) {
  const [mode, setMode] = useState<"equal" | "items">("equal");
  const [people, setPeople] = useState(2);
  // one entry per single unit of a dish: which person (index) had it
  const units = useMemo(() => lines.flatMap((l) => Array.from({ length: l.quantity }, (_, i) => ({ id: `${l.key}:${i}`, name: l.name, price: l.unit_price }))), [lines]);
  const [owner, setOwner] = useState<Record<string, number>>({});
  const [active, setActive] = useState(0);

  const subtotal = units.reduce((s, u) => s + u.price, 0);
  const extras = total - subtotal;
  const names = Array.from({ length: people }, (_, i) => `Person ${i + 1}`);

  const slips: Slip[] = useMemo(() => {
    if (mode === "equal") {
      const shares = splitEven(total, people);
      const sub = splitEven(subtotal, people);
      return names.map((person, i) => ({ person, lines: [{ name: "Equal share", amount: sub[i] }], extras: shares[i] - sub[i], total: shares[i] }));
    }
    const per = names.map(() => ({ lines: [] as Slip["lines"], food: 0 }));
    for (const u of units) {
      const p = owner[u.id];
      if (p === undefined || p >= people) continue;
      per[p].lines.push({ name: u.name, amount: u.price });
      per[p].food += u.price;
    }
    let extraLeft = extras;
    return names.map((person, i) => {
      const share = i === people - 1 ? extraLeft : subtotal ? Math.round((extras * per[i].food) / subtotal) : 0;
      extraLeft -= share;
      return { person, lines: per[i].lines, extras: share, total: per[i].food + share };
    });
  }, [mode, people, units, owner, total, subtotal, extras, names]);

  const unassigned = mode === "items" ? units.filter((u) => owner[u.id] === undefined || owner[u.id] >= people) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-xl bg-stone-100 p-1" role="tablist" aria-label="Split method">
          {(["equal", "items"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${mode === m ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"}`}
            >
              {m === "equal" ? "Split equally" : "By dish"}
            </button>
          ))}
        </div>
        <div className="flex items-center rounded-xl ring-1 ring-stone-200">
          <button onClick={() => setPeople((p) => Math.max(2, p - 1))} className="h-9 w-9 text-lg" aria-label="Fewer people">−</button>
          <span className="min-w-20 text-center text-sm font-semibold">{people} people</span>
          <button onClick={() => setPeople((p) => Math.min(20, p + 1))} className="h-9 w-9 text-lg" aria-label="More people">+</button>
        </div>
      </div>

      {mode === "items" && (
        <div className="space-y-2">
          <p className="text-xs text-stone-500">Pick a person, then tap the dishes they had.</p>
          <div className="flex flex-wrap gap-1.5">
            {names.map((n, i) => (
              <button
                key={n}
                onClick={() => setActive(i)}
                className={`rounded-full px-3 py-1 text-sm font-medium ${active === i ? "bg-stone-900 text-white" : "bg-white text-stone-700 ring-1 ring-stone-200"}`}
              >
                {n}
              </button>
            ))}
          </div>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {units.map((u) => {
              const p = owner[u.id];
              const assigned = p !== undefined && p < people;
              return (
                <li key={u.id}>
                  <button
                    onClick={() => setOwner((o) => ({ ...o, [u.id]: o[u.id] === active ? -1 : active }))}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ring-1 ${
                      assigned ? (p === active ? "bg-amber-50 ring-amber-400" : "bg-stone-50 ring-stone-200") : "bg-white ring-dashed ring-stone-300"
                    }`}
                  >
                    <span>{u.name}</span>
                    <span className="text-xs text-stone-500">{assigned ? names[p] : "tap to assign"} · {pkr(u.price)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <ul className="grid gap-2 sm:grid-cols-2">
        {slips.map((s) => (
          <li key={s.person} className="flex items-center justify-between rounded-xl bg-white px-4 py-3 ring-1 ring-stone-200">
            <span className="font-medium text-stone-800">{s.person}</span>
            <span className="text-lg font-bold tabular-nums text-stone-900">{pkr(s.total)}</span>
          </li>
        ))}
      </ul>
      {unassigned.length > 0 && (
        <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
          {unassigned.length} dish{unassigned.length > 1 ? "es" : ""} not assigned yet ({pkr(unassigned.reduce((s, u) => s + u.price, 0))}).
        </p>
      )}
      {extras !== 0 && <p className="text-xs text-stone-500">Tax and charges ({pkr(extras)}) are shared in proportion to what each person had.</p>}
      {onPrint && (
        <button
          onClick={() => onPrint(slips)}
          disabled={unassigned.length > 0}
          className="w-full rounded-xl bg-stone-900 py-3 font-semibold text-white disabled:opacity-50"
        >
          🖨 Print {people} slips
        </button>
      )}
    </div>
  );
}
