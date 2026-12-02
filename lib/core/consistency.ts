// A filing-level pass over the rulings of one run: the same tokens may not be called burned in
// one ruling and "left for an undeclared wallet" or "still where the filing says" in another.
import type { Ruling } from "./types";

const BURN_LABEL = /^Burn transaction/;

/** Fix contradictions in place; return what was found, in plain words, for the agent log. */
export function consistencyPass(rulings: Ruling[]): { issues: string[] } {
  const issues: string[] = [];
  // 1. Every transaction any ruling knows to be a burn.
  const burnTx = new Map<string, { at: string; by: string }>();
  for (const r of rulings) {
    for (const t of r.timeline ?? []) if (t.kind === "burn") burnTx.set(t.tx, { at: t.at, by: r.claimId });
    for (const e of r.exhibits) if (BURN_LABEL.test(e.label) && e.explorer) burnTx.set(e.explorer.split("/tx/")[1]?.split("?")[0] ?? "", { at: e.at, by: r.claimId });
  }
  burnTx.delete("");
  for (const r of rulings) {
    for (const t of r.timeline ?? []) {
      if (!burnTx.has(t.tx) || t.kind === "burn" || t.change >= 0) continue;
      issues.push(`${r.claimId}: tx ${t.tx.slice(0, 8)} is a burn (${burnTx.get(t.tx)!.by}) but was listed as a transfer; relabelled`);
      t.kind = "burn";
      t.counterparty = null;
      t.counterpartyDeclared = null;
    }
    // 2. No ruling may describe a known burn as tokens leaving for a wallet.
    const cites = (r.timeline ?? []).filter((t) => burnTx.has(t.tx));
    if (cites.length && /undeclared wallet|unknown owner/.test(r.headline + " " + r.shows) && !(r.timeline ?? []).some((t) => !burnTx.has(t.tx) && t.change < 0 && !t.counterpartyDeclared)) {
      issues.push(`${r.claimId}: wording said tokens left for a wallet where the chain shows a burn; reworded`);
      r.headline = r.headline.replace(/ left on ([^;,]+?) for an undeclared wallet/g, " burned on $1");
      r.shows = r.shows.replace(/to an unknown owner/g, "burned");
    }
  }
  // 3. An internal-move Holds whose destination's own ruling says the tokens were burned or moved on.
  const byRole = new Map<string, Ruling>();
  for (const r of rulings) {
    const m = r.said.match(/^(.+?) \S+…\S+ (?:\(.+\) )?holds /);
    if (r.rule === "W-201" && m) byRole.set(m[1], r);
  }
  for (const r of rulings) {
    if (r.rule !== "W-201" || r.verdict !== "holds") continue;
    const m = r.headline.match(/^Moved to declared (.+?) (\d{1,2} \w{3} \d{4})/);
    if (!m) continue;
    const dest = byRole.get(m[1]);
    if (!dest || dest === r || dest.verdict === "holds" || dest.verdict === "cant_check") continue;
    issues.push(`${r.claimId}: Holds via a move to ${m[1]}, but ${dest.claimId} rules ${dest.verdict} ("${dest.headline}"); re-ruled Changed since filing`);
    r.verdict = "changed";
    r.explanationRequested = false;
    r.headline = `Moved to declared ${m[1]} ${m[2]}; then ${dest.headline.replace(/^0 \S+ since [^;]+; /, "")}`;
    r.note = [r.note, `The receiving wallet's own ruling (${dest.claimId}) shows the tokens did not stay there; see it for the transactions.`].filter(Boolean).join(" ");
  }
  return { issues };
}

