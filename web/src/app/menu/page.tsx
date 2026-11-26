import { RESTAURANT_NAME } from "@/lib/format";
import type { Metadata } from "next";
import { Suspense } from "react";
import { getMenu } from "@/lib/menu-data";
import { getSettings, orderingOptions } from "@/lib/settings";
import { FEATURED_IDS } from "@/lib/demo-menu";
import MenuView from "./MenuView";

export const metadata: Metadata = { title: "Menu" };

type SP = Promise<{ t?: string }>;

export default function MenuPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<MenuSkeleton />}>
      <MenuData searchParams={searchParams} />
    </Suspense>
  );
}

async function MenuData({ searchParams }: { searchParams: SP }) {
  const { t } = await searchParams;
  const [menu, settings] = await Promise.all([getMenu(t), getSettings()]);

  return (
    <MenuView
      categories={menu.categories}
      items={menu.items}
      featuredIds={menu.demo ? FEATURED_IDS : []}
      tableToken={menu.table?.token ?? null}
      tableLabel={menu.table?.label ?? null}
      restaurantName={RESTAURANT_NAME}
      demo={menu.demo}
      ordering={orderingOptions(settings, menu.demo)}
    />
  );
}

function MenuSkeleton() {
  return (
    <div className="theme-dark min-h-dvh">
      <div className="mx-auto max-w-6xl space-y-6 p-6">
        <div className="h-8 w-48 animate-pulse rounded-full bg-white/10" />
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            <div className="h-14 w-3/4 animate-pulse rounded-2xl bg-white/10" />
            <div className="h-20 animate-pulse rounded-2xl bg-white/5" />
          </div>
          <div className="aspect-square animate-pulse rounded-full bg-white/5" />
        </div>
      </div>
    </div>
  );
}
