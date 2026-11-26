"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { checkOwnerPassword, createOwnerSession, OWNER_COOKIE } from "@/lib/owner-auth";

export async function ownerLogin(_prev: { error: string } | null, form: FormData): Promise<{ error: string } | null> {
  const password = String(form.get("password") ?? "");
  if (!checkOwnerPassword(password)) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return { error: "Wrong password" };
  }
  const { value, maxAge } = createOwnerSession();
  (await cookies()).set(OWNER_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/", // also sent to /api/push/subscribe
    maxAge,
  });
  redirect("/owner");
}

export async function ownerLogout() {
  const store = await cookies();
  store.delete({ name: OWNER_COOKIE, path: "/" });
  store.delete({ name: OWNER_COOKIE, path: "/owner" }); // cookies from before the path change
  redirect("/owner/login");
}
