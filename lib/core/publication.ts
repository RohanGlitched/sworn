// The publication gate. A real notice stays under review until a person has checked it by hand
// and the issuer has had 48 hours' notice. Until then nothing public may carry its finding: not
// the ruling page, not the register strip, not the API, not the agent log, not the home page.
// The worker keeps the full rulings in the state area (state/rulings/<filingId>.json) and
// publishes this projection to public/rulings/<filingId>.json.
//
// A withheld ruling keeps its claim id, rule and sealed rulingHash (so the Merkle proof still
// verifies), and shows only "Under review" with the notice number.
import type { Notice, Ruling, RulingSet, Verdict } from "./types";
import { zeroCounts } from "./types";

/** claimId -> notice id, for every real notice that is open and not yet checked by hand. */
export type GateMap = Map<string, string>;

export function gateMap(realNotices: Notice[] | null | undefined): GateMap {
  const m: GateMap = new Map();
  for (const n of realNotices ?? []) {
    if (n.demo) continue;
    if ((n.status ?? "open") !== "open") continue;
    if (n.review === "checked") continue;
    if (n.claimId) m.set(n.claimId, n.id);
  }
  return m;
}

export function withheldRuling(r: Ruling, notice: string): Ruling {
  return {
    claimId: r.claimId,
    filingId: r.filingId,
    slug: r.slug,
    rule: r.rule,
    ruleVersion: r.ruleVersion,
    verdict: "under_review",
    headline: `Under review (${notice})`,
    said: "",
    shows: `Notice ${notice} is under review. What it says is published only after a hand check and 48 hours' notice to the issuer.`,
    explanationRequested: false,
    exhibits: [],
    checkedAt: r.checkedAt,
    rulingHash: r.rulingHash,
    withheld: { notice },
  };
}

export function countsOf(rulings: Pick<Ruling, "verdict">[]): Record<Verdict, number> {
  const c = zeroCounts();
  for (const r of rulings) c[r.verdict]++;
  return c;
}

/** The public projection of a ruling set. */
export function gateSet<T extends RulingSet>(set: T, gate: GateMap): T {
  if (!set.rulings.some((r) => gate.has(r.claimId))) return { ...set, counts: { ...zeroCounts(), ...set.counts } };
  const rulings = set.rulings.map((r) => (gate.has(r.claimId) ? withheldRuling(r, gate.get(r.claimId)!) : r));
  return { ...set, rulings, counts: countsOf(rulings) };
}

/** Text that names a withheld claim, or repeats its finding, is replaced in public log lines. */
export function scrubText(text: string | undefined, withheld: { claimId: string; headline: string }[]): string | undefined {
  if (!text) return text;
  let out = text;
  for (const w of withheld) {
    if (w.headline && w.headline.length > 8 && out.includes(w.headline)) out = out.split(w.headline).join("(withheld: under review)");
    // "x-c7: Holds → Differs (W-201)" or "x-c7 differs …" up to the next separator
    const re = new RegExp(`${w.claimId.replace(/[-]/g, "\\-")}\\b[^;·|\\n]*`, "g");
    out = out.replace(re, `${w.claimId} (withheld: under review)`);
  }
  return out;
}
