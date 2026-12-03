// The publication gate. A real notice stays under review until a person has checked it by hand
// and the issuer has had 48 hours' notice. Until then nothing public may carry its finding: not
// the ruling page, not the register strip, not the API, not the agent log, not the home page.
// The worker keeps the full rulings in the state area (state/rulings/<filingId>.json) and
// publishes this projection to public/rulings/<filingId>.json.
//
// A withheld ruling keeps its claim id, rule and sealed rulingHash (so the Merkle proof still
// verifies), and shows only "Under review" with the notice number.
import type { LogEntry, Notice, Ruling, RulingSet, Verdict } from "./types";
import { zeroCounts } from "./types";

/** claimId -> notice id, for every real notice that is open and not yet checked by hand. */
export type GateMap = Map<string, string>;

/** The marker for a withheld ruling that has no public notice number: "held for hand-check". */
export const HELD = "held for hand-check";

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
      if (asksExplanation(r) && !checked.has(r.claimId) && !m.has(r.claimId)) m.set(r.claimId, HELD);
  return m;
}

/** Does this ruling ask the issuer for an explanation (and so file a notice)? */
export function asksExplanation(r: Pick<Ruling, "verdict" | "explanationRequested"> & { rule?: string }): boolean {
  // C-102 is a finding about Coingecko's data against the declared wallets, not about the issuer:
  // it never asks an issuer for an explanation and is never withheld.
  if (r.rule === "C-102") return false;
  if (r.verdict === "differs" || r.verdict === "breached" || r.verdict === "doesnt_add_up") return true;
  return r.verdict === "changed" && !!r.explanationRequested;
}

/** A withheld row's public id: the real claim id says which claim is held, so it never leaves the worker. */
export const heldId = (rulingHash: string | undefined) => `held-${(rulingHash ?? "").slice(0, 8)}`;

export function withheldRuling(r: Ruling, notice: string): Ruling {
  return {
    claimId: heldId(r.rulingHash),
    filingId: r.filingId,
    slug: r.slug,
    // no rule code and no rule version: either would say what the finding is about
    rule: "",
    ruleVersion: 0,
    verdict: "under_review",
    headline: notice.startsWith("N-") ? `Under review (${notice})` : "Under review",
    said: "",
    shows: notice.startsWith("N-")
      ? `Notice ${notice} is under review. What it says is published only after a hand check and 48 hours' notice to the issuer.`
      : "Held for hand-check. What it says is published only after a hand check and, if a notice follows, 48 hours' notice to the issuer.",
    explanationRequested: false,
    exhibits: [],
    checkedAt: r.checkedAt,
    rulingHash: r.rulingHash,
    evidenceRoot: r.evidenceRoot,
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
    out = out.replace(re, "a claim (withheld: under review)");
  }
  return out;
}

export type Withheld = { claimId: string; headline: string; slug?: string; notice?: string };

/**
 * Scrub one public log line: a withheld claim's finding goes (a claim id is replaced, notice numbers stay).
 * The verdict word in a filed-notice reason, and the Differs / Doesn't add up / Breached / Changed
 * tallies of a filing that has a withheld claim, are removed too.
 */
export function scrubEntry(e: LogEntry, withheld: Withheld[]): LogEntry {
  const ids = new Set(withheld.map((w) => w.claimId));
  const notices = withheld.map((w) => w.notice).filter((n): n is string => !!n && n.startsWith("N-"));
  const slugs = new Set(withheld.map((w) => w.slug).filter(Boolean));
  const out: LogEntry = { ...e, outputs: scrubText(e.outputs, withheld), action: scrubText(e.action, withheld) ?? e.action };
  if (e.subject && ids.has(e.subject)) out.subject = "a held claim";
  const about = (e.subject && ids.has(e.subject)) || notices.some((n) => e.action.includes(n));
  if (about && out.reason) out.reason = out.reason.replace(/[A-Z]-\d{3} ruled [^;·]*/g, "ruled (withheld: under review)");
  if (e.actor === "examiner" && e.subject && slugs.has(e.subject) && /^ruled \d+/.test(e.action) && out.outputs)
    out.outputs = out.outputs
      .split(" · ")
      .map((part, i) => (i === 0 ? part.split(", ").filter((x) => !/^\d+ (Differs|Breached|Doesn't add up|Changed since filing)$/.test(x)).join(", ") : part))
      .filter((x) => x !== "")
      .join(" · ");
  return out;
}

