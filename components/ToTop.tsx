"use client";
import { useEffect, useState } from "react";

const up = () => window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

const Arrow = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M4 11l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Floating button, shown once the reader is well down a page. */
export function ToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > 1600);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <button type="button" className={`to-top${show ? " on" : ""}`} aria-label="Back to the top of the page" tabIndex={show ? 0 : -1} aria-hidden={!show} onClick={up}>
      <Arrow />
    </button>
  );
}

/** The footer's own button. */
export function ToTopInline() {
  return (
    <button type="button" className="btn btn-sm" onClick={up}>
      <Arrow />
      Back to the top
    </button>
  );
}
