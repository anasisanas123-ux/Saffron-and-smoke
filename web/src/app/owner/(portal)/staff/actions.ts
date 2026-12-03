"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isOwner } from "@/lib/owner-auth";
import { getStaff } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isDbConfigured } from "@/lib/menu-data";

export type StaffActionState = { ok?: string; error?: string } | null;

const Role = z.enum(["admin", "kitchen", "waiter"]);
const Uuid = z.string().regex(/^[0-9a-f-]{36}$/i);

/** Owner (portal password) or a signed-in manager may manage staff. */
async function guard() {
  if (!(await isOwner()) && (await getStaff())?.role !== "admin") throw new Error("Not allowed");
  if (!isDbConfigured()) throw new Error("Connect Supabase first.");
  return createAdminClient();
}

/** Creates a login (email + password) and the staff row in one go. */
export async function addStaff(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  const parsed = z
    .object({
      name: z.string().trim().min(2, "Name is too short").max(80),
      email: z.string().trim().toLowerCase().email("Enter a valid email"),
      password: z.string().min(8, "Password needs at least 8 characters").max(72),
      role: Role,
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, email, password, role } = parsed.data;
  try {
    const db = await guard();
    const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
    let userId = data.user?.id;
    if (error) {
      // Existing account (e.g. re-adding someone): look it up and just give it a staff role.
      if (!/already|registered|exists/i.test(error.message)) return { error: error.message };
      const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
      userId = list.users.find((u) => u.email?.toLowerCase() === email)?.id;
      if (!userId) return { error: error.message };
    }
    const { error: staffErr } = await db.from("staff").upsert({ user_id: userId, name, role });
    if (!staffErr) {
      // re-adding a deactivated person: switch them back on
      await db.from("staff").update({ active: true }).eq("user_id", userId);
      await db.auth.admin.updateUserById(userId!, { ban_duration: "none" });
    }
    if (staffErr) return { error: staffErr.message };
    revalidatePath("/owner/staff");
    revalidatePath("/staff/admin/staff");
    return { ok: `${name} can now sign in at /staff/login with ${email}.` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed" };
  }
}

export async function updateStaff(userId: string, patch: { name?: string; role?: string }): Promise<StaffActionState> {
  const id = Uuid.safeParse(userId);
  const p = z.object({ name: z.string().trim().min(2).max(80).optional(), role: Role.optional() }).safeParse(patch);
  if (!id.success || !p.success) return { error: "Invalid input" };
  try {
    const db = await guard();
    const { error } = await db.from("staff").update(p.data).eq("user_id", id.data);
    if (error) return { error: error.message };
    revalidatePath("/owner/staff");
    revalidatePath("/staff/admin/staff");
    return { ok: "Saved" };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed" };
  }
}

export async function resetStaffPassword(userId: string, password: string): Promise<StaffActionState> {
  const id = Uuid.safeParse(userId);
  if (!id.success || password.length < 8 || password.length > 72) return { error: "Password needs at least 8 characters" };
  try {
    const db = await guard();
    const { error } = await db.auth.admin.updateUserById(id.data, { password });
    return error ? { error: error.message } : { ok: "Password changed" };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed" };
  }
}

/**
 * Deactivate (or restore) someone. Their login is blocked, but past shifts and
 * served orders stay in the reports — deleting the account would erase that history.
 */
export async function setStaffActive(userId: string, active: boolean): Promise<StaffActionState> {
  const id = Uuid.safeParse(userId);
  if (!id.success) return { error: "Invalid input" };
  try {
    const db = await guard();
    const { error } = await db.from("staff").update({ active }).eq("user_id", id.data);
    if (error) return { error: "Run supabase/upgrade_v2.sql first." };
    const { error: banErr } = await db.auth.admin.updateUserById(id.data, { ban_duration: active ? "none" : "876000h" });
    if (banErr) return { error: banErr.message };
    if (!active) await db.from("staff_shifts").update({ ended_at: new Date().toISOString() }).eq("user_id", id.data).is("ended_at", null);
    revalidatePath("/owner/staff");
    revalidatePath("/staff/admin/staff");
    return { ok: active ? "Restored" : "Deactivated" };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed" };
  }
}
