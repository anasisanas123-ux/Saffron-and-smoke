import { RESTAURANT_NAME } from "@/lib/format";
import type { Metadata } from "next";
import { Suspense } from "react";
import QRCode from "qrcode";
import { requireAdmin } from "@/lib/admin-guard";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/format";
import type { RestaurantTable } from "@/lib/types";
import TablesAdmin from "./TablesAdmin";

export const metadata: Metadata = { title: "Tables & QR" };

export default function TablesAdminPage() {
  return (
    <Suspense>
      <TablesData />
    </Suspense>
  );
}

async function TablesData() {
  await requireAdmin();
  const supabase = await createClient();
  const { data } = await supabase.from("restaurant_tables").select("*").order("code");
  const tables = (data ?? []) as RestaurantTable[];

  const base = siteUrl();
  const qrs = Object.fromEntries(
    await Promise.all(
      tables.map(async (t) => {
        const url = `${base}/t/${t.qr_token}`;
        const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
        return [t.id, { url, svg }] as const;
      }),
    ),
  );

  return <TablesAdmin tables={tables} qrs={qrs} restaurantName={RESTAURANT_NAME} />;
}
