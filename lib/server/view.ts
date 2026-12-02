import "server-only";
import type { Claim, Ruling } from "../core/types";
import { buildDoc, lettersFor } from "../view/doc";
import type { ClaimLite } from "@/components/ExhibitPanel";
import { getFiling, getSeal } from "./data";
import type { SealLite } from "@/components/Seal";

export function lite(c: Claim): ClaimLite {
  return { id: c.id, section: c.section, sub: c.sub ?? null, quote: c.quote, type: c.type };
}

/** Everything a ruled document needs, prepared on the server. */
export async function filingView(slug: string, opts: { only?: string[]; mode?: "full" | "excerpt" } = {}) {
  const f = await getFiling(slug);
  if (!f || !f.claims) return null;
  const doc = buildDoc(f.blocks, f.claims.kept, { only: opts.only, mode: opts.mode, hideTemplates: opts.mode === "excerpt" });
  const rulings: Record<string, Ruling | undefined> = {};
  for (const r of f.rulings?.rulings ?? []) rulings[r.claimId] = r;
  const claims: Record<string, ClaimLite> = {};
  for (const c of f.claims.kept) claims[c.id] = lite(c);
  const letters = lettersFor(doc.order, (id) => (rulings[id]?.exhibits.length ?? 0) > 0);
  return { ...f, claimsFile: f.claims, ruleSet: f.rulings, doc, rulings, claims, letters };
}

export async function sealLite(): Promise<SealLite | null> {
  const s = await getSeal();
  if (!s) return null;
  return { id: s.id, root: s.root, count: s.count, tx: s.tx, slot: s.slot, signer: s.signer, at: s.at, cluster: s.cluster, memo: s.memo };
}
