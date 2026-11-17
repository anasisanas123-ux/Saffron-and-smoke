import type { Metadata } from "next";
import { Suspense } from "react";
import OrderStatusView from "./OrderStatusView";

export const metadata: Metadata = { title: "Your order" };

type Params = Promise<{ id: string }>;
type SP = Promise<{ key?: string; payment?: string }>;

export default function OrderPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-md p-8"><div className="h-40 animate-pulse rounded-2xl bg-stone-100" /></main>}>
      <OrderInner params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function OrderInner({ params, searchParams }: { params: Params; searchParams: SP }) {
  const { id } = await params;
  const { key, payment } = await searchParams;
  return <OrderStatusView id={id} viewKey={key ?? ""} payment={payment ?? null} />;
}
