import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/lib/owner-auth";
import { loadPeriod } from "@/lib/owner-analytics";
import { isDbConfigured } from "@/lib/menu-data";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseDays, RangePicker } from "../ui";
import StaffAdmin, { type StaffRow } from "./StaffAdmin";

export const metadata: Metadata = { title: "Owner · Staff" };

type SP = Promise<{ days?: string }>;

export default function StaffPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <StaffData searchParams={searchParams} />
    </Suspense>
  );
}

async function StaffData({ searchParams }: { searchParams: SP }) {
  await requireOwner();
  const days = parseDays((await searchParams).days);

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">Staff</h1>
        <p className="text-sm text-stone-500">Add people, set roles, and see shifts and sales for each person.</p>
      </div>
      <RangePicker days={days} base="/owner/staff" />
    </div>
  );

  if (!isDbConfigured()) {
    return (
      <div className="space-y-4">
        {header}
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">Supabase isn&apos;t connected, so there are no staff accounts to manage yet.</p>
      </div>
    );
  }

  const db = createAdminClient();
  const [{ data, now }, staffRes, users] = await Promise.all([
    loadPeriod(days, 1),
    db.from("staff").select("*").order("created_at"),
    db.auth.admin.listUsers({ perPage: 1000 }),
  ]);
  const since = new Date(now - days * 86_400_000).toISOString();
  const shiftsRes = await db.from("staff_shifts").select("user_id, started_at, ended_at").or(`ended_at.is.null,ended_at.gte.${since}`);
  const v2Ready = !shiftsRes.error;

  const emails = new Map(users.data?.users.map((u) => [u.id, { email: u.email ?? "", lastSignIn: u.last_sign_in_at ?? null }]) ?? []);
  const ratingByOrder = new Map(data.reviews.map((r) => [r.order_id, r.rating]));

  const rows: StaffRow[] = (staffRes.data ?? []).map((s) => {
    const shifts = (shiftsRes.data ?? []).filter((sh) => sh.user_id === s.user_id);
    const hours = shifts.reduce((h, sh) => {
      const start = Math.max(new Date(sh.started_at).getTime(), now - days * 86_400_000);
      const end = sh.ended_at ? new Date(sh.ended_at).getTime() : now;
      return h + Math.max(0, end - start) / 3_600_000;
    }, 0);
    const served = data.orders.filter((o) => o.served_by === s.user_id && o.status === "served");
    const ratings = served.map((o) => ratingByOrder.get(o.id)).filter((r): r is number => r !== undefined);
    return {
      user_id: s.user_id,
      name: s.name,
      role: s.role,
      active: s.active ?? true,
      email: emails.get(s.user_id)?.email ?? "",
      lastSignIn: emails.get(s.user_id)?.lastSignIn ?? null,
      onShiftSince: shifts.find((sh) => !sh.ended_at)?.started_at ?? null,
      hours,
      shifts: shifts.length,
      ordersServed: served.length,
      revenueServed: served.reduce((sum, o) => sum + o.total, 0),
      avgRating: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      ratings: ratings.length,
    };
  });

  return (
    <div className="space-y-4">
      {header}
      {!v2Ready && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <b>Shifts and per-person sales need a one-time database update.</b> Run <code>supabase/upgrade_v2.sql</code> in Supabase → SQL Editor.
        </p>
      )}
      <StaffAdmin rows={rows} days={days} />
    </div>
  );
}
