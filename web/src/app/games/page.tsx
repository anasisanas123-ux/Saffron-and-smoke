import type { Metadata } from "next";
import Link from "next/link";
import GameCorner from "@/components/games/GameCorner";

export const metadata: Metadata = { title: "Games" };

export default function GamesPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-md space-y-4 bg-stone-50 px-4 py-8">
      <Link href="/menu" className="text-sm text-stone-500 hover:text-stone-800">
        ← Back to menu
      </Link>
      <GameCorner startOpen title="Game corner" />
    </main>
  );
}
