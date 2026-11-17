"use client";

import { useEffect, useRef, useState } from "react";

/**
 * 360° product spin from an ordered list of turntable frames.
 * - drag / swipe to rotate, with momentum when you let go
 * - mouse wheel / trackpad scroll rotates too
 * - auto-rotates until the user touches it
 */
export default function SpinViewer({
  frames,
  alt,
  className = "",
  autoRotate = true,
  showHint = true,
  showDial = true,
}: {
  frames: string[];
  alt: string;
  className?: string;
  autoRotate?: boolean;
  showHint?: boolean;
  showDial?: boolean;
}) {
  const n = frames.length;
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const [interacted, setInteracted] = useState(false);
  const pos = useRef(0); // fractional frame position
  const velocity = useRef(0);
  const drag = useRef<{ x: number; t: number } | null>(null);
  const raf = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    frames.forEach((src) => {
      const img = new Image();
      img.onload = img.onerror = () => !cancelled && setLoaded((c) => c + 1);
      img.src = src;
    });
    return () => {
      cancelled = true;
    };
  }, [frames]);

  const ready = loaded >= n;

  function show(p: number) {
    pos.current = p;
    setIndex((((Math.round(p) % n) + n) % n) as number);
  }

  // Auto-rotate until the first interaction
  useEffect(() => {
    if (!ready || interacted || !autoRotate || n < 2) return;
    let last = performance.now();
    let id = 0;
    const tick = (t: number) => {
      show(pos.current + ((t - last) / 1000) * 9); // ~4s per turn
      last = t;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, interacted, autoRotate, n]);

  function stopMomentum() {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
  }

  function momentum() {
    stopMomentum();
    const step = () => {
      velocity.current *= 0.94;
      if (Math.abs(velocity.current) < 0.02) return;
      show(pos.current + velocity.current);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }

  useEffect(() => stopMomentum, []);

  const pxPerFrame = () => (box.current ? box.current.clientWidth / n / 1.2 : 10);

  function onPointerDown(e: React.PointerEvent) {
    setInteracted(true);
    stopMomentum();
    velocity.current = 0;
    drag.current = { x: e.clientX, t: performance.now() };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current) return;
    const dx = drag.current.x - e.clientX;
    const now = performance.now();
    const df = dx / pxPerFrame();
    velocity.current = (df / Math.max(1, now - drag.current.t)) * 16;
    drag.current = { x: e.clientX, t: now };
    show(pos.current + df);
  }
  function onPointerUp() {
    if (!drag.current) return;
    drag.current = null;
    momentum();
  }
  function onWheel(e: React.WheelEvent) {
    if (Math.abs(e.deltaX) < Math.abs(e.deltaY) && !e.shiftKey) return; // let vertical page scroll through
    setInteracted(true);
    show(pos.current + (e.deltaX || e.deltaY) / 12);
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      setInteracted(true);
      show(pos.current + (e.key === "ArrowRight" ? 1 : -1));
      e.preventDefault();
    }
  }

  if (n === 0) return null;
  const deg = Math.round((index / n) * 360);

  return (
    <div
      ref={box}
      role="slider"
      aria-label={`${alt} — 360° view, use arrow keys or drag to rotate`}
      aria-valuemin={0}
      aria-valuemax={359}
      aria-valuenow={deg}
      tabIndex={0}
      className={`relative cursor-grab touch-pan-y select-none outline-none active:cursor-grabbing ${className}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      onKeyDown={onKeyDown}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={frames[index]} alt={alt} draggable={false} className="pointer-events-none h-full w-full object-contain" />

      {!ready && (
        <div className="absolute inset-x-[20%] bottom-2 h-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${(loaded / n) * 100}%` }} />
        </div>
      )}

      {showHint && (
        <div
          className={`pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-black/40 px-3 py-1.5 text-xs font-medium text-white backdrop-blur transition-opacity duration-500 ${
            interacted ? "opacity-0" : "opacity-100"
          }`}
        >
          <span className="inline-block animate-[swipe_1.6s_ease-in-out_infinite]">👆</span> Drag to spin 360°
        </div>
      )}

      {showDial && ready && (
        <div className="pointer-events-none absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/30 backdrop-blur">
          <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
            <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeOpacity=".15" strokeWidth="2.5" className="text-white" />
            <circle
              cx="18"
              cy="18"
              r="15"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={`${(deg / 360) * 94.2} 94.2`}
              className="text-amber-400"
            />
          </svg>
          <span className="text-[10px] font-semibold tabular-nums text-white">{deg}°</span>
        </div>
      )}
    </div>
  );
}
