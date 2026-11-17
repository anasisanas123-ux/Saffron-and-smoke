"use client";

import { useEffect, useState, createElement } from "react";

/**
 * Real 3D model (.glb) using Google's <model-viewer>.
 * Rotate / zoom with touch, and "View on your table" AR on supported phones
 * (Android Scene Viewer, iPhone Quick Look when a .usdz is provided).
 */
export default function ModelViewer({
  src,
  iosSrc,
  poster,
  alt,
  className = "",
}: {
  src: string;
  iosSrc?: string | null;
  poster?: string | null;
  alt: string;
  className?: string;
}) {
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    import("@google/model-viewer").then(() => setReady(true));
  }, []);

  if (!ready) {
    return <div className={`animate-pulse rounded-3xl bg-white/5 ${className}`} />;
  }

  return (
    <div className={`relative ${className}`}>
      {createElement(
        "model-viewer",
        {
          src,
          "ios-src": iosSrc ?? undefined,
          poster: poster ?? undefined,
          alt,
          "camera-controls": "",
          "auto-rotate": "",
          "auto-rotate-delay": "0",
          "rotation-per-second": "25deg",
          "interaction-prompt": "none",
          "touch-action": "pan-y",
          "shadow-intensity": "1.2",
          "shadow-softness": "0.9",
          "environment-image": "neutral",
          exposure: "1.05",
          "field-of-view": "28deg",
          ar: "",
          "ar-modes": "webxr scene-viewer quick-look",
          ref: (el: HTMLElement | null) => {
            if (!el || (el as HTMLElement & { _wired?: boolean })._wired) return;
            (el as HTMLElement & { _wired?: boolean })._wired = true;
            el.addEventListener("progress", (e) => setProgress((e as unknown as CustomEvent<{ totalProgress: number }>).detail.totalProgress));
          },
          style: { width: "100%", height: "100%", background: "transparent", "--poster-color": "transparent" },
        },
        createElement(
          "button",
          {
            slot: "ar-button",
            className:
              "absolute bottom-3 right-3 flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-stone-900 shadow-lg shadow-black/30 transition hover:scale-105",
          },
          "📱 View on your table",
        ),
        createElement("div", { slot: "progress-bar" }),
      )}
      {progress < 1 && (
        <div className="pointer-events-none absolute inset-x-[20%] bottom-2 h-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
      <div className="pointer-events-none absolute left-3 top-3 rounded-full border border-white/15 bg-black/30 px-3 py-1 text-xs font-medium text-white backdrop-blur">
        3D · drag · pinch to zoom
      </div>
    </div>
  );
}
