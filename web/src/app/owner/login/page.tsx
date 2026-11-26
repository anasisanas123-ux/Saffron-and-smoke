import type { Metadata } from "next";
import { RESTAURANT_NAME } from "@/lib/format";
import OwnerLoginForm from "./OwnerLoginForm";

export const metadata: Metadata = { title: "Owner login" };

export default function OwnerLoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-stone-100 px-4">
      <div className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-8 shadow-xl">
        <div>
          <p className="text-sm font-medium text-amber-700">{RESTAURANT_NAME}</p>
          <h1 className="text-2xl font-bold text-stone-900">Owner portal</h1>
          <p className="mt-1 text-sm text-stone-500">Sales analytics and customer food reviews.</p>
        </div>
        <OwnerLoginForm />
      </div>
    </main>
  );
}
