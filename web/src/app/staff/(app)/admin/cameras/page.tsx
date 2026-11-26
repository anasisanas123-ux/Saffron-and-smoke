import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/admin-guard";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/format";
import type { Camera, RestaurantTable, VisionSettings } from "@/lib/types";
import CamerasAdmin from "./CamerasAdmin";

export const metadata: Metadata = { title: "Cameras" };

export default function CamerasPage() {
  return (
    <Suspense>
      <CamerasData />
    </Suspense>
  );
}

async function CamerasData() {
  await requireAdmin();
  const supabase = await createClient();
  const [cams, tables, settings] = await Promise.all([
    supabase.from("cameras").select("*").order("created_at"),
    supabase.from("restaurant_tables").select("*").order("code"),
    supabase.from("vision_settings").select("*").eq("id", 1).maybeSingle(),
  ]);

  if (cams.error) {
    return (
      <div className="rounded-2xl bg-amber-50 p-6 text-amber-900">
        <h1 className="mb-2 text-xl font-bold">Cameras need a one-time database update</h1>
        <p>
          Open Supabase → SQL Editor, paste the contents of <code>supabase/cameras.sql</code> and press <b>Run</b>. Then reload this page.
        </p>
      </div>
    );
  }

  return (
    <CamerasAdmin
      initialCameras={(cams.data ?? []) as Camera[]}
      tables={(tables.data ?? []) as RestaurantTable[]}
      initialSettings={settings.data as VisionSettings | null}
      apiUrl={siteUrl()}
      apiKey={process.env.VISION_API_KEY ?? ""}
    />
  );
}
