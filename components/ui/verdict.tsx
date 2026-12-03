// Verdict marks: a dot, a pill, a pie of a filing's tally and a strip of its rulings.
// The verdict palette appears only in these small marks.
import type { CSSProperties } from "react";
import type { Verdict } from "@/lib/core/types";

export const V: Record<Verdict, { n: string; c: string }> = {
  holds: { n: "Holds", c: "var(--v-holds)" },
  differs: { n: "Differs", c: "var(--v-differs)" },
  breached: { n: "Breached", c: "var(--v-breached)" },
  changed: { n: "Changed since filing", c: "var(--v-changed)" },
  doesnt_add_up: { n: "Doesn't add up", c: "var(--v-dau)" },
  cant_check: { n: "Can't check", c: "var(--v-cant)" },
  under_review: { n: "Held for hand-check", c: "var(--v-review)" },
};
/** Severity order: what needs attention first. */
export const ORDER: Verdict[] = ["differs", "breached", "under_review", "doesnt_add_up", "changed", "holds", "cant_check"];

const cv = (c: string) => ({ "--c": c }) as CSSProperties;

export function Dot({ v, c }: { v?: Verdict; c?: string }) {
  return <i className="d" style={cv(c ?? V[v ?? "cant_check"].c)} aria-hidden="true" />;
}

export function Pill({ v, label, lg, className }: { v: Verdict; label?: string; lg?: boolean; className?: string }) {
  return (
    <span className={`pill${lg ? " lg" : ""}${className ? " " + className : ""}`}>
      <Dot v={v} />
      {label ?? V[v].n}
    </span>
  );
}

export function Pie({ counts, label }: { counts: Partial<Record<Verdict, number>> | null | undefined; label?: string }) {
  const total = Object.values(counts ?? {}).reduce((a, b) => a + (b ?? 0), 0) || 1;
  let at = 0;
  const stops: string[] = [];
  for (const k of ORDER) {
    const n = counts?.[k] ?? 0;
    if (!n) continue;
    const a = at;
    const b = at + (n / total) * 360;
    stops.push(`${V[k].c} ${a.toFixed(2)}deg ${b.toFixed(2)}deg`);
    at = b;
  }
  const bg = stops.length ? `conic-gradient(${stops.join(",")})` : "var(--line-3)";
  return <span className="pie" style={{ background: bg }} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

export function Strip({ marks, max = 12 }: { marks: Verdict[]; max?: number }) {
  const sorted = [...marks].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const shown = sorted.slice(0, max);
  return (
    <span className="strip" aria-hidden="true">
      {shown.map((v, i) => (
        <i key={i} className={v} style={cv(V[v].c)} />
      ))}
      {sorted.length > max ? <em>+{sorted.length - max}</em> : null}
    </span>
  );
}

const TK = ["#5e6ad2", "#26b5ce", "#4cb782", "#e8a64a", "#d4588f", "#8f7ef0", "#3d8bd9", "#c46a3b", "#6b8f71", "#b5739d"];
export const tkColor = (t: string) => TK[[...t].reduce((a, c) => a + c.charCodeAt(0), 0) % TK.length];

/** A token's initial on its colour: the avatar of a filing in lists. */
export function Tile({ ticker, size }: { ticker: string; size?: "sm" | "lg" }) {
  return (
    <span className={`tk${size ? " " + size : ""}`} style={cv(tkColor(ticker || "?"))} aria-hidden="true">
      {(ticker || "?")[0]}
    </span>
  );
}

/** The verdicts that ask the issuer to explain (a finding). */
export const isFinding = (v: Verdict) => v === "differs" || v === "breached" || v === "doesnt_add_up";
