import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

/** Supabase client acting as the logged-in staff user (RLS applies). */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // called from a Server Component — the proxy refreshes the session instead
        }
      },
    },
  });
}

/** Returns the staff row for the current user, or null. */
export async function getStaff() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  type Row = { user_id: string; name: string; role: string; active?: boolean };
  const first = await supabase.from("staff").select("user_id, name, role, active").eq("user_id", user.id).maybeSingle();
  const data = (first.error
    ? (await supabase.from("staff").select("user_id, name, role").eq("user_id", user.id).maybeSingle()).data // before upgrade_v2.sql
    : first.data) as Row | null;
  if (!data || data.active === false) return null;
  return { user_id: data.user_id as string, name: data.name as string, role: data.role as "admin" | "kitchen" | "waiter", email: user.email ?? "" };
}
