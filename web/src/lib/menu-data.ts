import "server-only";
import type { Category, MenuItem } from "./types";
import { DEMO_CATEGORIES, DEMO_ITEMS } from "./demo-menu";

/** True when Supabase env vars are present. Without them the site runs on the built-in demo menu. */
export function isDbConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes("example"));
}

export async function getMenu(tableToken?: string): Promise<{
  categories: Category[];
  items: MenuItem[];
  table: { token: string; label: string } | null;
  demo: boolean;
}> {
  if (!isDbConfigured()) {
    return {
      categories: DEMO_CATEGORIES,
      items: DEMO_ITEMS,
      table: tableToken ? { token: tableToken, label: `Table ${tableToken.replace(/\D/g, "") || "1"}` } : null,
      demo: true,
    };
  }

  const { createAdminClient } = await import("./supabase/admin");
  const db = createAdminClient();
  const [{ data: categories }, { data: items }, tableRes] = await Promise.all([
    db.from("categories").select("id, name, sort_order").order("sort_order"),
    db.from("menu_items").select("*").order("sort_order").order("name"),
    tableToken ? db.from("restaurant_tables").select("label").eq("qr_token", tableToken).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return {
    categories: (categories ?? []) as Category[],
    items: (items ?? []) as MenuItem[],
    table: tableRes.data && tableToken ? { token: tableToken, label: tableRes.data.label } : null,
    demo: false,
  };
}
