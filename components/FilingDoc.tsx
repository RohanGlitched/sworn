"use client";
import { useState, type ReactNode } from "react";
import type { Ruling } from "@/lib/core/types";
import type { DocModel } from "@/lib/view/doc";
import { RuledDoc } from "./RuledDoc";
import type { ClaimLite } from "./ExhibitPanel";

/** The full ruling page document. Re-runs replace a claim's ruling in place. */
export function FilingDoc(p: { doc: DocModel; claims: Record<string, ClaimLite>; rulings: Record<string, Ruling | undefined>; letters: Record<string, string>; slug: string; caption: ReactNode; closing: ReactNode }) {
  const [rulings, setRulings] = useState(p.rulings);
  return (
    <RuledDoc
      doc={p.doc}
      claims={p.claims}
      rulings={rulings}
      stored={p.rulings}
      letters={p.letters}
      slug={p.slug}
      allowRerun
      caption={p.caption}
      closing={p.closing}
      onRuling={(r) => setRulings((m) => ({ ...m, [r.claimId]: r }))}
    />
  );
}
