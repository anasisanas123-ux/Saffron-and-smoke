import { RESTAURANT_NAME } from "@/lib/format";
import Link from "next/link";
import { Suspense } from "react";
import { getStaff } from "@/lib/supabase/server";
import type { Metadata } from "next";
import SignOutButton from "./SignOutButton";
import ShiftButton from "./ShiftButton";
import StaffAlerts from "./StaffAlerts";
import EnablePush from "@/components/EnablePush";

// Installable staff app (Add to Home screen) — see app/staff.webmanifest/route.ts
export const metadata: Metadata = {
  manifest: "/staff.webmanifest",
  appleWebApp: { capable: true, title: "Staff", statusBarStyle: "default" },
};

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-stone-100" />}>
      <StaffShell>{children}</StaffShell>
    </Suspense>
  );
}

async function StaffShell({ children }: { children: React.ReactNode }) {
  const staff = await getStaff();
  if (!staff) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-stone-700">
          Your account is signed in but is not registered as staff.
          <br />
          Ask an admin to add you (see README → “Create your first admin”).
        </p>
        <SignOutButton />
      </main>
    );
  }

  const links = [
    { href: "/staff/kitchen", label: "🍳 Kitchen" },
    { href: "/staff/tables", label: "🪑 Floor" },
    ...(staff.role === "admin"
      ? [
          { href: "/staff/admin/menu", label: "📋 Menu" },
          { href: "/staff/admin/tables", label: "🔳 Tables & QR" },
          { href: "/staff/admin/cameras", label: "📷 Cameras" },
          { href: "/staff/admin/staff", label: "👥 Staff" },
          { href: "/owner", label: "📊 Analytics & reviews" },
        ]
      : []),
  ];

  return (
    <div className="min-h-dvh bg-stone-100">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-2">
          <span className="mr-2 font-bold text-stone-900">{RESTAURANT_NAME} · Staff</span>
          <nav className="flex flex-wrap gap-1">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="rounded-lg px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100">
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-2 text-sm text-stone-500">
            <ShiftButton userId={staff.user_id} />
            <EnablePush audience="staff" compact />
            <span className="hidden sm:inline">
              {staff.name || staff.email} ({staff.role})
            </span>
            <SignOutButton />
          </div>
        </div>
        {staff.role !== "kitchen" && <StaffAlerts />}
      </header>
      <main className="mx-auto max-w-7xl p-4">{children}</main>
    </div>
  );
}
