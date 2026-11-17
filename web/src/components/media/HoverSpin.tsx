"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Card thumbnail that spins through its 360° frames while hovered (desktop),
 * or once when it scrolls into view (touch devices). Falls back to the cover image.
 */
export default function HoverSpin({ cover, frames, alt, className = "" }: { cover: string; frames: string[]; alt: string; className?: string }) {
  const [frame, setFrame] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const preloaded = useRef(false);
  const el = useRef<HTMLDivElement>(null);

  function preload() {
    if (preloaded.current) return;
    preloaded.current = true;
    frames.forEach((f) => {
      const i = new Image();
      i.src = f;
    });
  }

  function start(loops = Infinity) {
    if (frames.length < 2 || timer.current) return;
    preload();
    let i = 0;
    let total = 0;
    timer.current = setInterval(() => {
      i = (i + 1) % frames.length;
      total++;
      setFrame(i);
      if (total >= loops * frames.length) stop();
    }, 55);
  }

  function stop() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setFrame(null);
  }

  // Touch devices: spin once when the card first becomes visible
  useEffect(() => {
    if (!el.current || frames.length < 2 || window.matchMedia("(hover: hover)").matches) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          start(1);
          io.disconnect();
        }
      },
      { threshold: 0.7 },
    );
    io.observe(el.current);
    return () => {
      io.disconnect();
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frames]);

  return (
    <div ref={el} className={className} onPointerEnter={(e) => e.pointerType === "mouse" && start()} onPointerLeave={stop}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={frame === null ? cover : frames[frame]} alt={alt} loading="lazy" draggable={false} className="h-full w-full object-contain" />
    </div>
  );
}
