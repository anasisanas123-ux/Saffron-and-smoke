"use client";

import { useState, useSyncExternalStore } from "react";
import MemoryMatch from "./MemoryMatch";
import SpiceCatcher from "./SpiceCatcher";
import SamosaJalebi from "./SamosaJalebi";

const GAMES = [
  { id: "catch", icon: "🍲", name: "Spice Catcher", Game: SpiceCatcher },
  { id: "memory", icon: "🃏", name: "Memory Match", Game: MemoryMatch },
  { id: "xo", icon: "🥟", name: "Samosa vs Jalebi", Game: SamosaJalebi },
] as const;

/** Small game corner for customers waiting for their food. Collapsed until opened. */
export default function GameCorner({ startOpen = false, title = "Play while you wait" }: { startOpen?: boolean; title?: string }) {
  const [open, setOpen] = useState(startOpen);
  const [game, setGame] = useState<(typeof GAMES)[number]["id"]>("catch");
  const Active = GAMES.find((g) => g.id === game)!.Game;
  // Games use random decks and saved scores, so they only render in the browser.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-stone-100 transition hover:ring-amber-300"
      >
        <span>
          <span className="block font-semibold text-stone-900">🎮 {title}</span>
          <span className="text-sm text-stone-500">3 quick games — no download</span>
        </span>
        <span className="text-2xl">→</span>
      </button>
    );
  }

  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-100">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-stone-900">🎮 {title}</h2>
        {!startOpen && (
          <button onClick={() => setOpen(false)} className="text-sm text-stone-500 hover:text-stone-800">
            Close
          </button>
        )}
      </div>
      <div className="flex gap-1 rounded-xl bg-stone-100 p-1" role="tablist">
        {GAMES.map((g) => (
          <button
            key={g.id}
            role="tab"
            aria-selected={game === g.id}
            onClick={() => setGame(g.id)}
            className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold sm:text-sm ${game === g.id ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"}`}
          >
            {g.icon} {g.name}
          </button>
        ))}
      </div>
      {mounted ? <Active key={game} /> : <div className="h-80 animate-pulse rounded-2xl bg-stone-100" />}
    </section>
  );
}
