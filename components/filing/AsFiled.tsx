// The filing as written, with every public claim the reader found underlined in its verdict colour.
// A claim held for hand-check is not marked; its sentence reads like any other.
import type { Block } from "@/lib/core/filing";
import type { Verdict } from "@/lib/core/types";
import { V } from "@/components/ui/verdict";
import { AfShell } from "./AfShell";

export interface AfClaim {
  id: string; // the claim shown in the list (an aliased follower maps to its lead)
  quote: string;
  verdict: Verdict;
  headline?: string;
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

function render(b: Block, claims: AfClaim[]): { node: React.ReactNode; marks: AfClaim[] } {
  const text = b.text;
  const low = norm(text);
  // character-level match on the original text, ignoring case; fall back to marking the whole block
  const spans: { s: number; e: number; c: AfClaim }[] = [];
  for (const c of claims) {
    const q = c.quote.replace(/\s+/g, " ").trim();
    if (!q) continue;
    const i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i >= 0) spans.push({ s: i, e: i + q.length, c });
  }
  spans.sort((a, z) => a.s - z.s);
  const clean: typeof spans = [];
  for (const sp of spans) if (!clean.length || sp.s >= clean[clean.length - 1].e) clean.push(sp);
  if (clean.length) {
    const out: React.ReactNode[] = [];
    let at = 0;
    clean.forEach((sp, k) => {
      if (sp.s > at) out.push(text.slice(at, sp.s));
      out.push(
        <a key={k} href={`#${sp.c.id}`} className="af-m" data-claim={sp.c.id} style={{ "--c": V[sp.c.verdict].c } as React.CSSProperties} title={V[sp.c.verdict].n}>
          {text.slice(sp.s, sp.e)}
        </a>,
      );
      at = sp.e;
    });
    if (at < text.length) out.push(text.slice(at));
    return { node: out, marks: clean.map((x) => x.c) };
  }
  // a quote that spans blocks (a table row): mark the block when the quote contains it
  const whole = claims.find((c) => low.length > 24 && norm(c.quote).includes(low));
  if (whole)
    return {
      node: (
        <a href={`#${whole.id}`} className="af-m" data-claim={whole.id} style={{ "--c": V[whole.verdict].c } as React.CSSProperties} title={V[whole.verdict].n}>
          {text}
        </a>
      ),
      marks: [whole],
    };
  return { node: text, marks: [] };
}

/** The ruling beside a marked sentence: its verdict and one-line finding. */
function Margin({ marks }: { marks: AfClaim[] }) {
  if (!marks.length) return null;
  return (
    <div className="af-mr">
      {marks.map((c) => (
        <a key={c.id} href={`#${c.id}`} style={{ "--c": V[c.verdict].c } as React.CSSProperties}>
          <b>{V[c.verdict].n}</b>
          {c.headline ? <span>{c.headline}</span> : null}
        </a>
      ))}
    </div>
  );
}

export function AsFiled({ blocks, claims, issuer, initial }: { blocks: Block[]; claims: AfClaim[]; issuer: string; initial: string }) {
  const body = blocks.filter((b) => !b.template && b.text.trim());
  return (
    <AfShell initial={initial} label={`${issuer}'s filing as written`}>
      {body.map((b) => {
        const sect = b.section ? `§${b.section}${b.sub ?? ""}` : "";
        if (b.kind === "h2" || b.kind === "h3" || b.kind === "h4") return b.kind === "h2" ? <h4 key={b.id} className="af-h">{b.text}</h4> : <h5 key={b.id} className="af-h2">{b.text}</h5>;
        const r = b.kind === "row" && b.cells?.length ? { node: b.cells.join("  |  "), marks: [] as AfClaim[] } : render(b, claims);
        const cls = b.kind === "li" ? "af-li" : b.kind === "row" ? "af-row" : "af-p";
        return (
          <div key={b.id} className={`af-b${r.marks.length ? " marked" : ""}`}>
            <p className={cls} style={b.kind === "li" ? { marginLeft: (b.depth ?? 0) * 16 } : undefined} data-sect={sect}>
              {r.node}
            </p>
            <Margin marks={r.marks} />
          </div>
        );
      })}
    </AfShell>
  );
}
