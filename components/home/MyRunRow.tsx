"use client";
// The visitor's own run as one more row in the measured-timings table: filled by BreachDemo's events.
import { useEffect, useState } from "react";

export const MYRUN_EVENT = "sworn-myrun";
export type MyRun = { state: "idle" | "running" | "done"; elapsed?: number; seal?: number };

export function MyRunRow({ medianMs }: { medianMs?: number }) {
  const [r, setR] = useState<MyRun>({ state: "idle" });
  useEffect(() => {
    const on = (e: Event) => setR((e as CustomEvent<MyRun>).detail);
    window.addEventListener(MYRUN_EVENT, on);
    return () => window.removeEventListener(MYRUN_EVENT, on);
  }, []);
  return (
    <tr className={`dm-mine ${r.state}`}>
      <td>Your run, to a sealed notice</td>
      <td className="n" colSpan={3} aria-live="polite">
        {r.state === "done" && r.seal ? (
          <>
            <b>{(r.seal / 1000).toFixed(1)} s</b>
            {medianMs ? <span className="faint"> vs {(medianMs / 1000).toFixed(1)} s median</span> : null}
          </>
        ) : r.state === "running" ? (
          <>Running, {Math.round(r.elapsed ?? 0)} s since you pressed</>
        ) : (
          <span className="faint">Press the button</span>
        )}
      </td>
    </tr>
  );
}
