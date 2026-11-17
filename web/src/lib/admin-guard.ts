import "server-only";
import { redirect } from "next/navigation";
import { getStaff } from "@/lib/supabase/server";

export async function requireAdmin() {
  const staff = await getStaff();
  if (staff?.role !== "admin") redirect("/staff/kitchen");
  return staff;
}
