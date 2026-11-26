"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Clock in / out. Hours show up per person in the Owner portal → Staff. */
export default function ShiftButton({ userId }: { userId: string }) {
  const supabase = createClient();
  const [open, setOpen] = useState<{ id: string; started_at: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("staff_shifts").select("id, started_at").eq("user_id", userId).is("ended_at", null).maybeSingle();
    setReady(!error); // table missing → hide the button until upgrade_v2.sql is run
    setOpen(data);
  }, [supabase, userId]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  async function toggle() {
    setBusy(true);
    if (open) {
      if (!confirm("End your shift now?")) return setBusy(false);
      await supabase.from("staff_shifts").update({ ended_at: new Date().toISOString() }).eq("id", open.id);
    } else {
      await supabase.from("staff_shifts").insert({ user_id: userId });
    }
    await load();
    setBusy(false);
  }

  if (!ready) return null;
  const mins = open ? Math.max(0, Math.floor((now - new Date(open.started_at).getTime()) / 60_000)) : 0;
  return (
    <button
      onClick={toggle}
      disabled={busy}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${open ? "bg-green-50 text-green-800 hover:bg-green-100" : "bg-stone-900 text-white hover:bg-stone-700"}`}
      title={open ? "Tap to end your shift" : "Tap when you start work"}
    >
      {open ? `● On shift ${Math.floor(mins / 60)}h ${mins % 60}m · End` : "▶ Start shift"}
    </button>
  );
}
