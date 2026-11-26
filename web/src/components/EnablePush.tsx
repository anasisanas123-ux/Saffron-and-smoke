"use client";

import { useEffect, useState } from "react";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function urlB64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

type State = "unsupported" | "off" | "on" | "blocked" | "busy" | "error";

/** Registers the service worker and subscribes this device to push alerts. */
export default function EnablePush({ audience, compact = false }: { audience: "staff" | "owner"; compact?: boolean }) {
  const [state, setState] = useState<State>("busy");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!KEY || !("serviceWorker" in navigator) || !("PushManager" in window)) return !cancelled && setState("unsupported");
      if (Notification.permission === "denied") return !cancelled && setState("blocked");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.getSubscription();
      if (!cancelled) setState(sub ? "on" : "off");
    })().catch(() => !cancelled && setState("unsupported"));
    return () => {
      cancelled = true;
    };
  }, []);

  async function turnOn() {
    setState("busy");
    setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "blocked" : "off");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToBytes(KEY) }));
      const res = await fetch("/api/push/subscribe?test=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audience, subscription: sub.toJSON() }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not save");
      setState("on");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Something went wrong");
      setState("error");
    }
  }

  async function turnOff() {
    setState("busy");
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
      await sub.unsubscribe();
    }
    setState("off");
  }

  const base = compact ? "rounded-lg px-3 py-1.5 text-sm" : "rounded-xl px-4 py-2 text-sm font-semibold";
  if (state === "unsupported") return compact ? null : <p className="text-sm text-stone-500">Push notifications are not available on this device/browser{KEY ? "" : " (server VAPID keys not set)"}.</p>;
  if (state === "blocked") return <span className={`${base} text-stone-500`} title="Allow notifications for this site in your browser settings">🔕 Notifications blocked</span>;
  return (
    <span className="inline-flex items-center gap-2">
      {state === "on" ? (
        <button onClick={turnOff} className={`${base} bg-green-50 text-green-800 hover:bg-green-100`} title="Turn off notifications on this device">
          🔔 Alerts on
        </button>
      ) : (
        <button onClick={turnOn} disabled={state === "busy"} className={`${base} bg-amber-100 text-amber-900 hover:bg-amber-200 disabled:opacity-50`}>
          🔔 {compact ? "Enable alerts" : "Turn on notifications on this device"}
        </button>
      )}
      {msg && <span className="text-xs text-red-600">{msg}</span>}
    </span>
  );
}
