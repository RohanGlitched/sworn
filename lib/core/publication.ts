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

export function gateMap(realNotices: Notice[] | null | undefined, sets: Pick<RulingSet, "rulings">[] = []): GateMap {
  const m: GateMap = new Map();
  const checked = new Set<string>();
  for (const n of realNotices ?? []) {
    if (n.demo) continue;
    if ((n.status ?? "open") !== "open") continue;
    if (n.review === "checked") {
      if (n.claimId) checked.add(n.claimId);
      continue;
    }
    if (n.claimId) m.set(n.claimId, n.id);
  }
  // A ruling that asks the issuer for an explanation is withheld from the moment it is made, even
  // before its notice is filed: nothing reaches a public page ahead of the hand check.
  for (const set of sets)
    for (const r of set.rulings)
      if (asksExplanation(r) && !checked.has(r.claimId) && !m.has(r.claimId)) m.set(r.claimId, "a notice being filed");
  return m;
}

/** Does this ruling ask the issuer for an explanation (and so file a notice)? */
export function asksExplanation(r: Pick<Ruling, "verdict" | "explanationRequested">): boolean {
  if (r.verdict === "differs" || r.verdict === "breached" || r.verdict === "doesnt_add_up") return true;
  return r.verdict === "changed" && !!r.explanationRequested;
}

export function withheldRuling(r: Ruling, notice: string): Ruling {
  return {
    claimId: r.claimId,
    filingId: r.filingId,
    slug: r.slug,
    rule: r.rule,
    ruleVersion: r.ruleVersion,
    verdict: "under_review",
    headline: notice.startsWith("N-") ? `Under review (${notice})` : "Under review",
    said: "",
    shows: `${notice.startsWith("N-") ? `Notice ${notice}` : "A notice on this claim"} is under review. What it says is published only after a hand check and 48 hours' notice to the issuer.`,
    explanationRequested: false,
    exhibits: [],
    checkedAt: r.checkedAt,
    rulingHash: r.rulingHash,
    withheld: { notice: notice.startsWith("N-") ? notice : "" },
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
