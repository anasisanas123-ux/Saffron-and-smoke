"use client";

import { useEffect, useRef, useState } from "react";
import { readBest, saveBest } from "./storage";

const GOOD = ["🍅", "🧅", "🥔", "🍗", "🥕", "🧄", "🍋", "🥚"];
const BAD = "🌶️";

interface Drop {
  x: number;
  y: number;
  vy: number;
  emoji: string;
  bad: boolean;
}

/** Move the pot left/right to catch ingredients. Each chilli costs a life. */
export default function SpiceCatcher() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"ready" | "playing" | "over">("ready");
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [best, setBest] = useState<number | null>(() => readBest("catcher"));
  const potX = useRef(0.5); // 0..1 of width

  useEffect(() => {
    if (state !== "playing") return;
    const cv = canvas.current!;
    const ctx = cv.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const resize = () => {
      cv.width = cv.clientWidth * dpr;
      cv.height = cv.clientHeight * dpr;
    };
    resize();
    window.addEventListener("resize", resize);

    let drops: Drop[] = [];
    let s = 0;
    let l = 3;
    let last = performance.now();
    let spawnIn = 0;
    let raf = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const W = cv.width;
      const H = cv.height;
      const size = 34 * dpr;
      const speedUp = 1 + s / 25;

      spawnIn -= dt;
      if (spawnIn <= 0) {
        const bad = Math.random() < 0.22 + Math.min(0.15, s / 200);
        drops.push({ x: size / 2 + Math.random() * (W - size), y: -size, vy: (120 + Math.random() * 80) * dpr * speedUp, emoji: bad ? BAD : GOOD[Math.floor(Math.random() * GOOD.length)], bad });
        spawnIn = Math.max(0.3, 0.9 / speedUp);
      }

      const px = potX.current * W;
      const potW = 70 * dpr;
      const potY = H - 30 * dpr;

      ctx.clearRect(0, 0, W, H);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `${size}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`;

      const keep: Drop[] = [];
      for (const d of drops) {
        d.y += d.vy * dt;
        const caught = d.y > potY - 20 * dpr && d.y < potY + 10 * dpr && Math.abs(d.x - px) < potW / 2;
        if (caught) {
          if (d.bad) l -= 1;
          else s += 1;
          continue;
        }
        if (d.y > H + size) continue; // missed: no penalty
        ctx.fillText(d.emoji, d.x, d.y);
        keep.push(d);
      }
      drops = keep;

      ctx.font = `${44 * dpr}px system-ui, "Apple Color Emoji", "Segoe UI Emoji"`;
      ctx.fillText("🍲", px, potY);

      setScore(s);
      setLives(l);
      if (l <= 0) {
        setBest(saveBest("catcher", s, "high"));
        setState("over");
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [state]);

  function move(e: React.PointerEvent) {
    const r = e.currentTarget.getBoundingClientRect();
    potX.current = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") potX.current = Math.max(0, potX.current - 0.08);
      if (e.key === "ArrowRight") potX.current = Math.min(1, potX.current + 0.08);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm text-stone-600">
        <span>
          Score: <b className="tabular-nums text-stone-900">{score}</b>
        </span>
        <span aria-label={`${lives} lives`}>{"❤️".repeat(Math.max(0, lives))}</span>
        <span>Best: {best ?? "–"}</span>
      </div>
      <div
        className="relative h-80 touch-none select-none overflow-hidden rounded-2xl bg-gradient-to-b from-sky-100 to-amber-50 ring-1 ring-stone-200"
        onPointerMove={move}
        onPointerDown={move}
      >
        <canvas ref={canvas} className="h-full w-full" />
        {state !== "playing" && (
          <div className="absolute inset-0 grid place-items-center bg-white/70 p-4 text-center backdrop-blur-sm">
            <div className="space-y-2">
              <p className="text-4xl">🍲</p>
              <p className="text-sm text-stone-700">
                {state === "over" ? (
                  <>
                    Too spicy! You caught <b>{score}</b> ingredients.
                  </>
                ) : (
                  <>Slide to move the pot. Catch ingredients, dodge the 🌶️ chillies!</>
                )}
              </p>
              <button
                onClick={() => {
                  setScore(0);
                  setLives(3);
                  setState("playing");
                }}
                className="rounded-xl bg-amber-600 px-5 py-2 font-semibold text-white"
              >
                {state === "over" ? "Play again" : "Start"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
