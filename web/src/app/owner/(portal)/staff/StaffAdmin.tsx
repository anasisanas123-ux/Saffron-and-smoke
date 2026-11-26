"use client";

import { useActionState, useState, useTransition } from "react";
import { pkr, timeAgo } from "@/lib/format";
import { addStaff, resetStaffPassword, setStaffActive, updateStaff, type StaffActionState } from "./actions";

export interface StaffRow {
  user_id: string;
  name: string;
  role: "admin" | "kitchen" | "waiter";
  active: boolean;
  email: string;
  lastSignIn: string | null;
  onShiftSince: string | null;
  hours: number;
  shifts: number;
  ordersServed: number;
  revenueServed: number;
  avgRating: number | null;
  ratings: number;
}

const ROLES = { admin: "Manager (everything)", kitchen: "Kitchen", waiter: "Waiter" } as const;
const input = "w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-amber-500";

export default function StaffAdmin({ rows, days }: { rows: StaffRow[]; days: number }) {
  const [added, add, adding] = useActionState(addStaff, null);
  const [msg, setMsg] = useState<StaffActionState>(null);
  const [pending, start] = useTransition();
  const [showInactive, setShowInactive] = useState(false);

  const run = (p: Promise<StaffActionState>) => start(async () => setMsg(await p));
  const visible = rows.filter((r) => showInactive || r.active);
  const inactiveCount = rows.filter((r) => !r.active).length;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <section className="space-y-3 lg:col-span-2">
        {msg && <p className={`text-sm ${msg.error ? "text-red-600" : "text-green-700"}`}>{msg.error ?? `✓ ${msg.ok}`}</p>}
        {visible.length === 0 && <div className="rounded-2xl bg-white p-6 text-center text-stone-500 ring-1 ring-stone-200">No staff yet — add your first person.</div>}
        {visible.map((r) => (
          <article key={r.user_id} className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 ${r.active ? "" : "opacity-60"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-stone-900">
                  {r.name || "(no name)"}{" "}
                  {r.onShiftSince && <span className="ml-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">● on shift {timeAgo(r.onShiftSince).replace(" ago", "")}</span>}
                  {!r.active && <span className="ml-1 rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-600">deactivated</span>}
                </p>
                <p className="text-xs text-stone-500">
                  {r.email} · last sign-in {r.lastSignIn ? timeAgo(r.lastSignIn) : "never"}
                </p>
              </div>
              <select
                defaultValue={r.role}
                disabled={pending || !r.active}
                onChange={(e) => run(updateStaff(r.user_id, { role: e.target.value }))}
                className="rounded-lg border border-stone-200 px-2 py-1 text-sm"
                aria-label={`Role for ${r.name}`}
              >
                {Object.entries(ROLES).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Stat label={`Hours (${days}d)`} value={`${r.hours.toFixed(1)} h`} sub={`${r.shifts} shifts`} />
              <Stat label="Orders served" value={String(r.ordersServed)} />
              <Stat label="Sales served" value={pkr(r.revenueServed)} />
              <Stat label="Guest rating" value={r.avgRating ? `${r.avgRating.toFixed(1)} ★` : "–"} sub={r.ratings ? `${r.ratings} reviews` : undefined} />
            </dl>

            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              <button
                disabled={pending}
                onClick={() => {
                  const name = prompt("Name", r.name);
                  if (name && name !== r.name) run(updateStaff(r.user_id, { name }));
                }}
                className="rounded-lg px-2 py-1 text-stone-600 hover:bg-stone-100"
              >
                Rename
              </button>
              <button
                disabled={pending}
                onClick={() => {
                  const pw = prompt(`New password for ${r.name} (at least 8 characters)`);
                  if (pw) run(resetStaffPassword(r.user_id, pw));
                }}
                className="rounded-lg px-2 py-1 text-stone-600 hover:bg-stone-100"
              >
                Reset password
              </button>
              {r.active ? (
                <button
                  disabled={pending}
                  onClick={() => confirm(`Deactivate ${r.name}? They won't be able to sign in. Their history stays.`) && run(setStaffActive(r.user_id, false))}
                  className="ml-auto rounded-lg px-2 py-1 text-red-700 hover:bg-red-50"
                >
                  Deactivate
                </button>
              ) : (
                <button disabled={pending} onClick={() => run(setStaffActive(r.user_id, true))} className="ml-auto rounded-lg px-2 py-1 text-green-700 hover:bg-green-50">
                  Restore
                </button>
              )}
            </div>
          </article>
        ))}
        {inactiveCount > 0 && (
          <button onClick={() => setShowInactive((v) => !v)} className="text-sm text-stone-500 underline">
            {showInactive ? "Hide" : "Show"} {inactiveCount} deactivated
          </button>
        )}
        <p className="text-xs text-stone-500">
          “Orders served” counts orders a person marked as <i>Served</i> on the kitchen screen. Shifts come from the Start/End shift button in the staff app.
        </p>
      </section>

      <form action={add} className="h-fit space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200">
        <h2 className="font-semibold text-stone-900">➕ Add staff</h2>
        <input name="name" required placeholder="Name" className={input} />
        <input name="email" type="email" required placeholder="Email (used to sign in)" className={input} />
        <input name="password" type="text" required minLength={8} placeholder="Password (min 8 characters)" className={input} autoComplete="new-password" />
        <select name="role" defaultValue="waiter" className={input}>
          {Object.entries(ROLES).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button disabled={adding} className="w-full rounded-xl bg-amber-600 py-2.5 font-semibold text-white disabled:opacity-60">
          {adding ? "Adding…" : "Add person"}
        </button>
        {added && <p className={`text-sm ${added.error ? "text-red-600" : "text-green-700"}`}>{added.error ?? added.ok}</p>}
        <p className="text-xs text-stone-500">Kitchen staff see the kitchen screen; waiters see the kitchen and floor; managers see everything.</p>
      </form>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-stone-50 p-2.5">
      <dt className="text-xs text-stone-500">{label}</dt>
      <dd className="font-semibold tabular-nums text-stone-900">{value}</dd>
      {sub && <dd className="text-xs text-stone-500">{sub}</dd>}
    </div>
  );
}
