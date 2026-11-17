import type { Metadata } from "next";
import Link from "next/link";
import { CREDITS } from "@/lib/demo-menu";

export const metadata: Metadata = { title: "Media credits" };

export default function CreditsPage() {
  return (
    <main className="theme-dark min-h-dvh px-6 py-12">
      <div className="mx-auto max-w-3xl">
        <Link href="/menu" className="text-sm text-white/50 hover:text-white">← Back to menu</Link>
        <h1 className="mt-4 font-display text-4xl font-semibold">Media credits</h1>
        <p className="mt-2 text-white/55">Demo images and 3D scans are used under the licenses below.</p>
        <ul className="mt-8 space-y-3">
          {CREDITS.map((c) => (
            <li key={c.title + c.what} className="glass rounded-2xl p-4 text-sm">
              <p className="font-medium text-white">{c.what}</p>
              <p className="mt-1 text-white/55">
                “{c.title}” by {c.author} — <span className="text-amber-300">{c.license}</span> —{" "}
                <a href={c.source} target="_blank" rel="noreferrer" className="underline hover:text-white">
                  source
                </a>
              </p>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
