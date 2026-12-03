import type { Metadata } from "next";
import { Suspense } from "react";
import { requireOwner } from "@/lib/owner-auth";
import { parseDays } from "../ui";
import StaffManager from "./StaffManager";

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
  return <StaffManager days={parseDays((await searchParams).days)} base="/owner/staff" />;
}
