"use client";
// The app window rests tilted back and flattens as the page scrolls. Reduced motion holds the resting tilt.
import { useEffect } from "react";

export function HeroTilt() {
  useEffect(() => {
    const win = document.getElementById("win");
    if (!win) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rest = () => (window.innerWidth < 641 ? 7 : 10);
    let raf = 0;
    const set = () => {
      raf = 0;
      const k = reduce ? 0 : Math.min(1, window.scrollY / 460);
      win.style.setProperty("--tilt", (rest() * (1 - k)).toFixed(2) + "deg");
    };
    set();
    const on = () => {
      if (!raf) raf = requestAnimationFrame(set);
    };
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    const t = setTimeout(() => win.classList.add("settled"), reduce ? 0 : 2000);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      clearTimeout(t);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}
