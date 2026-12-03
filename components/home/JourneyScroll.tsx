"use client";
// Scroll-linked state for the ruling journey: the step crossing the middle of the screen becomes the
// active one. One IntersectionObserver, no scroll listener; under reduced motion the stage still follows
// the steps but nothing animates (the CSS drops its transitions).
import { useEffect } from "react";

export function JourneyScroll({ id }: { id: string }) {
  useEffect(() => {
    const root = document.getElementById(id);
    if (!root || !("IntersectionObserver" in window)) return;
    const steps = Array.from(root.querySelectorAll<HTMLElement>("[data-j]"));
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) if (e.isIntersecting) root.setAttribute("data-step", (e.target as HTMLElement).dataset.j ?? "1");
      },
      { rootMargin: "-42% 0px -42% 0px", threshold: 0 },
    );
    steps.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [id]);
  return null;
}
