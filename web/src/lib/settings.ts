import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { isDbConfigured } from "@/lib/menu-data";
import type { OrderingOptions, RestaurantSettings } from "@/lib/types";

export const DEFAULT_SETTINGS: RestaurantSettings = {
  takeaway_enabled: true,
  delivery_enabled: true,
  delivery_fee: 150,
  delivery_min_order: 0,
  late_after_minutes: 20,
  notify_email: "",
  daily_summary_enabled: true,
  bad_review_threshold: 2,
};

/** Restaurant settings (Owner portal → Settings). Falls back to defaults before upgrade_v2.sql is run. */
export async function getSettings(): Promise<RestaurantSettings & { ready: boolean }> {
  if (!isDbConfigured()) return { ...DEFAULT_SETTINGS, ready: false };
  const { data, error } = await createAdminClient().from("restaurant_settings").select("*").eq("id", 1).maybeSingle();
  if (error || !data) return { ...DEFAULT_SETTINGS, ready: false };
  return { ...DEFAULT_SETTINGS, ...data, ready: true };
}

export function orderingOptions(s: RestaurantSettings & { ready: boolean }, demo: boolean): OrderingOptions {
  // Takeaway/delivery need the new order columns, so they stay off until the upgrade has been run.
  const on = s.ready || demo;
  return { takeaway: on && s.takeaway_enabled, delivery: on && s.delivery_enabled, deliveryFee: s.delivery_fee, deliveryMin: s.delivery_min_order };
}
