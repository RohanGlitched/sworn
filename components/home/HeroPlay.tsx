"use client";
import { useEffect, useRef, type ReactNode } from "react";

// Runs as the HTML is parsed, before any JavaScript bundle loads: if the sheet is on screen, the replay starts now.
const START = `(function(){try{var s=document.currentScript,e=s&&s.previousElementSibling;if(e&&e.getBoundingClientRect().top<innerHeight*0.85)document.documentElement.classList.add("hs-go")}catch(_){}})()`;

/** Starts the hero sheet's rulings at once when its top is on screen as the page is parsed, otherwise as soon as it scrolls into view. */
export function HeroPlay({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const root = document.documentElement;
    if (!el || root.classList.contains("hs-go")) return;
    const go = () => root.classList.add("hs-go");
    if (!("IntersectionObserver" in window)) return go();
    const io = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) {
          go();
          io.disconnect();
        }
      },
      { threshold: 0, rootMargin: "0px 0px -12% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <div className="hs-play" ref={ref}>
        {children}
      </div>
      <script dangerouslySetInnerHTML={{ __html: START }} suppressHydrationWarning />
    </>
  );
}
