import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/admin-guard";
import MenuAdmin from "./MenuAdmin";

export const metadata: Metadata = { title: "Menu admin" };

export default function MenuAdminPage() {
  return (
    <Suspense>
      <Guarded />
    </Suspense>
  );
}

async function Guarded() {
  await requireAdmin();
  return <MenuAdmin />;
}
