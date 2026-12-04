"use client";
// The scroll box of the "As filed" pane: it follows the claim selected in the ruling list (IssueShell
// announces each selection) and opens at the selected claim's mark. Scrolls only its own box, never the page.
import { useEffect, useRef, type ReactNode } from "react";

export const SEL_EVENT = "sworn-sel";

export function AfShell({ children, initial, label }: { children: ReactNode; initial: string; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const go = (id: string, smooth: boolean) => {
      const el = box.current;
      if (!el || !id) return;
      const marks = [...el.querySelectorAll<HTMLElement>("[data-claim]")];
      marks.forEach((m) => m.classList.toggle("sel", m.dataset.claim === id));
      const m = marks.find((x) => x.dataset.claim === id);
      if (!m) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const top = m.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - el.clientHeight / 3;
      el.scrollTo({ top: Math.max(0, top), behavior: smooth && !still ? "smooth" : "auto" });
    };
    go(initial, false);
    const on = (e: Event) => go((e as CustomEvent<string>).detail, true);
    window.addEventListener(SEL_EVENT, on);
    return () => window.removeEventListener(SEL_EVENT, on);
  }, [initial]);
  return (
    <div className="af" ref={box} role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}
