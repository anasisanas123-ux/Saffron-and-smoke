import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { RESTAURANT_NAME } from "@/lib/format";
import { requireOwner } from "@/lib/owner-auth";
import { ownerLogout } from "../actions";

// Installable owner app (Add to Home screen) — see app/owner.webmanifest/route.ts
export const metadata: Metadata = {
  manifest: "/owner.webmanifest",
  appleWebApp: { capable: true, title: "Owner", statusBarStyle: "default" },
};

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-stone-100" />}>
      <OwnerShell>{children}</OwnerShell>
    </Suspense>
  );
}

async function OwnerShell({ children }: { children: React.ReactNode }) {
  await requireOwner();
  return (
    <div className="min-h-dvh bg-stone-100">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-2">
          <span className="mr-2 font-bold text-stone-900">{RESTAURANT_NAME} · Owner</span>
          <nav className="flex flex-wrap gap-1">
            <Link href="/owner" className="rounded-lg px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100">
              📈 Analytics
            </Link>
            <Link href="/owner/reviews" className="rounded-lg px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100">
              ⭐ Food reviews
            </Link>
            <Link href="/owner/staff" className="rounded-lg px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100">
              👥 Staff
            </Link>
            <Link href="/owner/settings" className="rounded-lg px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100">
              ⚙️ Settings
            </Link>
          </nav>
          <form action={ownerLogout} className="ml-auto">
            <button className="rounded-lg px-3 py-1.5 text-sm text-stone-500 hover:bg-stone-100">Sign out</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4">{children}</main>
    </div>
  );
}
