import type { Metadata } from "next";
import { Suspense } from "react";
import BillView from "./BillView";

export const metadata: Metadata = { title: "Bill" };

type Params = Promise<{ tableId: string }>;

export default function BillPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
      <BillInner params={params} />
    </Suspense>
  );
}

async function BillInner({ params }: { params: Params }) {
  const { tableId } = await params;
  return <BillView tableId={tableId} />;
}
