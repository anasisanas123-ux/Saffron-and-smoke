"use client";

import { useEffect, useState } from "react";

type Cell = "S" | "J" | null;
const ICON = { S: "🥟", J: "🍥" } as const;
const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function winner(b: Cell[]): Cell | "draw" | null {
  for (const [a, c, d] of LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  return b.every(Boolean) ? "draw" : null;
}

function minimax(b: Cell[], turn: "S" | "J"): number {
  const w = winner(b);
  if (w === "J") return 1;
  if (w === "S") return -1;
  if (w === "draw") return 0;
  const scores = b.map((c, i) => {
    if (c) return null;
    const next = [...b];
    next[i] = turn;
    return minimax(next, turn === "J" ? "S" : "J");
  }).filter((s): s is number => s !== null);
  return turn === "J" ? Math.max(...scores) : Math.min(...scores);
}

/** The phone plays Jalebi; it is clever but makes a random move 30% of the time so you can win. */
function cpuMove(b: Cell[]): number {
  const free = b.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
  if (Math.random() < 0.3) return free[Math.floor(Math.random() * free.length)];
  let best = free[0];
  let bestScore = -Infinity;
  for (const i of free) {
    const next = [...b];
    next[i] = "J";
    const s = minimax(next, "S");
    if (s > bestScore) [best, bestScore] = [i, s];
  }
  return best;
}

export default function SamosaJalebi() {
  const [board, setBoard] = useState<Cell[]>(Array(9).fill(null));
  const [tally, setTally] = useState({ you: 0, phone: 0, draw: 0 });
  const result = winner(board);
  const cpuTurn = !result && board.filter(Boolean).length % 2 === 1;

  function place(i: number, who: "S" | "J") {
    const next = board.map((c, j) => (j === i ? who : c));
    setBoard(next);
    const r = winner(next);
    if (r) setTally((t) => (r === "S" ? { ...t, you: t.you + 1 } : r === "J" ? { ...t, phone: t.phone + 1 } : { ...t, draw: t.draw + 1 }));
  }

  useEffect(() => {
    if (!cpuTurn) return;
    const t = setTimeout(() => place(cpuMove(board), "J"), 450);
    return () => clearTimeout(t);
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm text-stone-600">
        <span>{ICON.S} You: <b className="text-stone-900">{tally.you}</b></span>
        <span>Draws: {tally.draw}</span>
        <span>{ICON.J} Phone: <b className="text-stone-900">{tally.phone}</b></span>
      </div>
      <div className="mx-auto grid max-w-[18rem] grid-cols-3 gap-2">
        {board.map((c, i) => (
          <button
            key={i}
            disabled={!!c || !!result || cpuTurn}
            onClick={() => place(i, "S")}
            aria-label={c ? (c === "S" ? "Samosa" : "Jalebi") : `Empty square ${i + 1}`}
            className="grid aspect-square place-items-center rounded-xl bg-amber-50 text-4xl ring-1 ring-amber-200 transition enabled:hover:bg-amber-100"
          >
            {c ? ICON[c] : ""}
          </button>
        ))}
      </div>
      <p className="text-center text-sm text-stone-700">
        {result === "S" ? "🎉 Samosa wins!" : result === "J" ? "Jalebi wins this round 😄" : result === "draw" ? "It’s a draw!" : cpuTurn ? "Phone is thinking…" : "Your turn — you are 🥟"}
      </p>
      {result && (
        <button onClick={() => setBoard(Array(9).fill(null))} className="mx-auto block rounded-xl bg-amber-600 px-5 py-2 font-semibold text-white">
          Play again
        </button>
      )}
    </div>
  );
}
