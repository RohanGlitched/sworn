import "server-only";
// The ruling the home page opens on, chosen from the published data at render time. No id is typed in.
//
// A candidate must be: public (its filing has nothing held for hand-check and no notice under review,
// and the claim has no open notice), a real finding (Changed, Differs or Breached), a quote from the
// filing, and a figure that moved. A ceiling statement ("capped at", "maximum supply") is never chosen:
// a burn does not break a cap, so "Changed since filing" on it misleads. Sworn's own Coingecko-data
// check (C-102) has no filing quote and is not chosen. Best score wins; ties go to the larger move.
import { getFiling, getNotices, getRegister } from "@/lib/server/data";
import type { Ruling, Verdict } from "@/lib/core/types";

const CEILING = /\b(cap|capped|capping|max(?:imum)?(?: supply)?|hard[- ]?cap|fixed supply|never exceed|no more than|at most)\b/i;
const WEIGHT: Partial<Record<Verdict, number>> = { breached: 30, changed: 20, differs: 10 };

export interface HeroPick {
  slug: string;
  claimId: string;
  score: number;
}

export async function pickHero(): Promise<HeroPick | null> {
  const [reg, notices] = await Promise.all([getRegister(), getNotices()]);
  const open = notices.filter((n) => !n.demo && (n.status ?? "open") === "open");
  const rows = reg.rows.filter((r) => !r.meta.demo && r.counts && !r.counts.under_review && (r.counts.changed || r.counts.differs || r.counts.breached));
  let best: HeroPick | null = null;
  let bestMove = -1;
  for (const row of rows) {
    if (open.some((n) => n.slug === row.meta.slug && n.underReview)) continue;
    const f = await getFiling(row.meta.slug);
    if (!f?.rulings || !f.claims) continue;
    if (f.rulings.rulings.some((r) => r.verdict === "under_review" || r.withheld)) continue;
    for (const r of f.rulings.rulings as Ruling[]) {
      const w = WEIGHT[r.verdict];
      if (!w || r.rule === "C-102") continue;
      if (open.some((n) => n.slug === row.meta.slug && n.claimId === r.claimId)) continue;
      const c = f.claims.kept.find((x) => x.id === r.claimId);
      if (!c?.quote || CEILING.test(c.quote)) continue;
      const move = Math.abs(r.delta?.percent ?? 0);
      const moved = (r.rule === "S-101" && r.delta?.tokens != null && move >= 1) || (r.timeline?.length ?? 0) > 0;
      if (!moved) continue;
      const score = w + (r.exhibits.length >= 3 ? 3 : 0) + (r.timeline?.length ? 2 : 0) + (r.rulingHash ? 1 : 0);
      if (!best || score > best.score || (score === best.score && move > bestMove)) {
        best = { slug: row.meta.slug, claimId: r.claimId, score };
        bestMove = move;
      }
    }
  }
  return best;
}
