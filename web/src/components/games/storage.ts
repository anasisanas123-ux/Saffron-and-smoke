/** Per-device best scores. Storage can be blocked (private mode), so every access is guarded. */
export function readBest(game: string): number | null {
  try {
    const v = localStorage.getItem(`game-best-${game}`);
    return v === null ? null : Number(v);
  } catch {
    return null;
  }
}

/** Saves `score` if it beats the stored best ("high" = bigger is better). Returns the best. */
export function saveBest(game: string, score: number, better: "high" | "low"): number {
  const prev = readBest(game);
  const isBetter = prev === null || (better === "high" ? score > prev : score < prev);
  if (!isBetter) return prev!;
  try {
    localStorage.setItem(`game-best-${game}`, String(score));
  } catch {
    /* ignore */
  }
  return score;
}
