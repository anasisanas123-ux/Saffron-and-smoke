import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/admin-guard";
import StaffManager from "@/app/owner/(portal)/staff/StaffManager";
import { parseDays } from "@/app/owner/(portal)/ui";

export const metadata: Metadata = { title: "Staff" };

type SP = Promise<{ days?: string }>;

// Managers (admin role) can create and manage staff accounts here, without the owner password.
export default function StaffAdminPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <StaffData searchParams={searchParams} />
    </Suspense>
  );
}

async function StaffData({ searchParams }: { searchParams: SP }) {
  await requireAdmin();
  return <StaffManager days={parseDays((await searchParams).days)} base="/staff/admin/staff" />;
}
