"use client";
import { useEffect, useRef, type ReactNode } from "react";

/** Starts the hero sheet's rulings when at least a third of it is on screen (at once on desktop). */
export function HeroPlay({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const go = () => el.classList.add("go");
    if (!("IntersectionObserver" in window)) return go();
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          go();
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div className="hs-play" ref={ref}>
      {children}
    </div>
  );
}
