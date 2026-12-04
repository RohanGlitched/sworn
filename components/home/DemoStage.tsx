"use client";
// A calm picture of the one thing the demonstration shows: the lock opens, the verdict flips to
// Breached, the seal's hash resolves. It only reflects the run's real state; it never plays on its own.
import { useEffect, useRef, useState } from "react";

const HEX = "0123456789abcdef";

/** Text that settles from noise into its real value once, when the value first arrives. */
function Resolve({ value, width }: { value: string | null; width: number }) {
  const [txt, setTxt] = useState(() => "·".repeat(width));
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (!value) {
      seen.current = null;
      setTxt("·".repeat(width));
      return;
    }
    if (seen.current === value) return;
    seen.current = value;
    if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setTxt(value);
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 700);
      const fixed = Math.floor(k * value.length);
      setTxt(value.slice(0, fixed) + Array.from({ length: value.length - fixed }, () => HEX[Math.floor(Math.random() * 16)]).join(""));
      if (k < 1) raf = requestAnimationFrame(step);
      else setTxt(value);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, width]);
  return <span className="mono">{txt}</span>;
}

export function DemoStage({ opened, breached, cured, seal, idle }: { opened: boolean; breached: boolean; cured: boolean; seal: string | null; idle: boolean }) {
  const verdict = cured ? "Holds again" : breached ? "Breached" : "Holds";
  const vc = breached && !cured ? "breached" : "holds";
  return (
    <div className={`bd-stage${idle ? " idle" : ""}`} role="img" aria-label={`Team wallet lock ${opened ? "opened" : "closed"}, ruling ${verdict}, seal ${seal ? "written" : "not yet written"}`}>
      <div className={`bs-cell bs-lock${opened ? " open" : ""}`}>
        <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
          <path className="shackle" d="M15 21v-6a9 9 0 0 1 18 0v6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <rect x="10" y="21" width="28" height="20" rx="5" fill="currentColor" opacity=".16" stroke="currentColor" strokeWidth="2.5" />
          <circle cx="24" cy="31" r="2.6" fill="currentColor" />
        </svg>
        <span className="k">Team wallet</span>
        <b>{opened ? "Lock broken" : "Locked to 2027"}</b>
      </div>
      <span className="bs-arrow" aria-hidden="true" />
      <div className="bs-cell bs-verdict">
        <span className="k">Rule W-202</span>
        <span className={`bs-chip v-${vc}`} key={verdict}>
          {verdict}
        </span>
        <b>{breached ? (cured ? "Cured, notice closed" : "Notice filed") : "No transfer since filing"}</b>
      </div>
      <span className="bs-arrow" aria-hidden="true" />
      <div className="bs-cell bs-seal">
        <span className="k">Seal memo, devnet</span>
        <Resolve value={seal ? `${seal.slice(0, 10)}…${seal.slice(-6)}` : null} width={17} />
        <b>{seal ? "Hash written" : "Waiting for the notice"}</b>
      </div>
    </div>
  );
}
