"use client";

import { useEffect, useState } from "react";
import { readBest, saveBest } from "./storage";

const FOODS = ["🍛", "🥟", "🍢", "🍗", "🥭", "🍰", "🥐", "🍹"];

interface Card {
  id: number;
  food: string;
  matched: boolean;
}

function shuffle(): Card[] {
  const deck = [...FOODS, ...FOODS].map((food, id) => ({ id, food, matched: false }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** Flip two cards, find all 8 food pairs in as few moves as possible. */
export default function MemoryMatch() {
  const [deck, setDeck] = useState<Card[]>(() => shuffle());
  const [open, setOpen] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [best, setBest] = useState<number | null>(() => readBest("memory"));
  const won = deck.every((c) => c.matched);

  useEffect(() => {
    if (open.length !== 2) return;
    const [a, b] = open;
    const t = setTimeout(
      () => {
        if (deck[a].food === deck[b].food) {
          const next = deck.map((c, i) => (i === a || i === b ? { ...c, matched: true } : c));
          setDeck(next);
          if (next.every((c) => c.matched)) setBest(saveBest("memory", moves, "low"));
        }
        setOpen([]);
      },
      deck[a].food === deck[b].food ? 250 : 750,
    );
    return () => clearTimeout(t);
  }, [open, deck, moves]);

  function flip(i: number) {
    if (open.length === 2 || open.includes(i) || deck[i].matched) return;
    if (open.length === 1) setMoves((m) => m + 1);
    setOpen((o) => [...o, i]);
  }

  function restart() {
    setDeck(shuffle());
    setOpen([]);
    setMoves(0);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm text-stone-600">
        <span>
          Moves: <b className="tabular-nums text-stone-900">{moves}</b>
        </span>
        <span>Best: {best ?? "–"}</span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {deck.map((c, i) => {
          const shown = c.matched || open.includes(i);
          return (
            <button
              key={c.id}
              onClick={() => flip(i)}
              aria-label={shown ? c.food : "Hidden card"}
              className={`grid aspect-square place-items-center rounded-xl text-3xl transition-all duration-300 ${
                shown ? "bg-amber-50 ring-2 ring-amber-300 [transform:rotateY(0)]" : "bg-gradient-to-br from-amber-400 to-orange-500 [transform:rotateY(180deg)]"
              } ${c.matched ? "opacity-60" : ""}`}
            >
              {shown ? c.food : ""}
            </button>
          );
        })}
      </div>
      {won && (
        <div className="rounded-xl bg-green-50 p-3 text-center text-sm text-green-800">
          🎉 All pairs in {moves} moves!{" "}
          <button onClick={restart} className="font-semibold underline">
            Play again
          </button>
        </div>
      )}
    </div>
  );
}
