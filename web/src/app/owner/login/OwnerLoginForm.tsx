"use client";

import { useActionState } from "react";
import { ownerLogin } from "../actions";

export default function OwnerLoginForm() {
  const [state, action, pending] = useActionState(ownerLogin, null);
  return (
    <form action={action} className="space-y-4">
      <input
        type="password"
        name="password"
        required
        autoFocus
        autoComplete="current-password"
        placeholder="Owner password"
        aria-label="Owner password"
        className="w-full rounded-xl border border-stone-200 px-4 py-3 outline-none focus:border-amber-500"
      />
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button disabled={pending} className="w-full rounded-xl bg-amber-600 py-3 font-semibold text-white disabled:opacity-60">
        {pending ? "Checking…" : "Enter"}
      </button>
    </form>
  );
}
