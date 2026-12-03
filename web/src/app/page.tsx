import Link from "next/link";
import { RESTAURANT_NAME, SHOW_3D } from "@/lib/format";
import { DEMO_ITEMS, FEATURED_IDS } from "@/lib/demo-menu";
import LandingHero from "./LandingHero";

export default function Home() {
  const showcase = SHOW_3D
    ? DEMO_ITEMS.filter((i) => i.spin_frames.length > 1).slice(0, 4)
    : FEATURED_IDS.map((id) => DEMO_ITEMS.find((i) => i.id === id)!).filter(Boolean);

  return (
    <main className="theme-dark grain relative min-h-dvh overflow-hidden">
      <div className="pointer-events-none absolute -left-40 -top-40 h-[560px] w-[560px] rounded-full bg-amber-500/15 blur-[130px]" />
      <div className="pointer-events-none absolute -right-32 bottom-0 h-[520px] w-[520px] rounded-full bg-orange-600/15 blur-[130px]" />

      <div className="relative z-10 mx-auto flex min-h-dvh max-w-6xl flex-col px-6 sm:px-10">
        <nav className="flex items-center justify-between py-6">
          <span className="font-display text-2xl font-semibold tracking-tight">{RESTAURANT_NAME}</span>
          <span className="flex gap-5">
            <Link href="/staff/login" className="text-sm text-white/50 transition hover:text-white">
              Staff login →
            </Link>
            <Link href="/owner" className="text-sm text-white/50 transition hover:text-white">
              Owner →
            </Link>
          </span>
        </nav>

        <LandingHero items={showcase} />

        <section className="grid gap-4 pb-12 sm:grid-cols-3">
          {[
            SHOW_3D
              ? ["🔄", "See it before you order", "Spin every signature dish in 360° or place it on your table in AR."]
              : ["🍛", "Real food, real photos", "Browse the full menu with photos, prices and spice levels."],
            ["📱", "Order from your table", "Scan the QR, tap what you like — it goes straight to the kitchen."],
            ["⚡", "Track it live", "Watch your order move from the pass to your table — and play a game while you wait."],
          ].map(([icon, title, text]) => (
            <div key={title} className="glass rounded-3xl p-6 transition hover:-translate-y-1 hover:border-amber-300/30">
              <div className="text-3xl">{icon}</div>
              <h3 className="mt-3 font-display text-xl font-semibold">{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-white/55">{text}</p>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
