// A filing-level pass over the rulings of one run: the same tokens may not be called burned in
// one ruling and "sent to an undeclared wallet" or "still where the filing says" in another.
import type { Ruling } from "./types";

const BURN_LABEL = /^Burn transaction/;

/**
 * Fix contradictions in place; return what was found, in plain words, for the agent log.
 * `addresses` maps a claim id to the wallet address it declares, so a move between two declared
 * wallets is matched by address (two wallets may share a role label).
 */
export function consistencyPass(rulings: Ruling[], addresses?: Map<string, string>): { issues: string[] } {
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
      // a transaction that burned some tokens and sent others has two legs; only a lone transfer is relabelled
      const legs = (r.timeline ?? []).filter((x) => x.tx === t.tx);
      if (legs.some((x) => x.kind === "burn")) continue;
      issues.push(`${r.claimId}: tx ${t.tx.slice(0, 8)} is a burn (${burnTx.get(t.tx)!.by}) but was listed as a transfer; relabelled`);
      t.kind = "burn";
      t.counterparty = null;
      t.counterpartyDeclared = null;
      t.counterpartyAccount = null;
      t.counterpartyName = null;
      t.counterpartyProgram = null;
    }
    // 2. No ruling may describe a known burn as tokens leaving for a wallet.
    const cites = (r.timeline ?? []).filter((t) => burnTx.has(t.tx));
    const otherUndeclared = (r.timeline ?? []).some((t) => !burnTx.has(t.tx) && t.change < 0 && !t.counterpartyDeclared && !t.counterpartyProgram);
    if (cites.length && /undeclared wallet|unknown owner/.test(r.headline + " " + r.shows) && !otherUndeclared) {
      issues.push(`${r.claimId}: wording said tokens left for a wallet where the chain shows a burn; reworded`);
      r.headline = r.headline
        .replace(/ left on ([^;,]+?) for an undeclared wallet/g, " burned on $1")
        .replace(/ to an undeclared wallet (\d{1,2} \w{3} \d{4})/g, " burned $1");
      r.shows = r.shows.replace(/to an unknown owner/g, "burned").replace(/to an undeclared wallet/g, "burned");
    }
  }
  // 3. An internal-move Holds whose destination's own ruling says the tokens were burned or moved on.
  //    The destination is found by address when the claims are known, else by its role label.
  const byAddress = new Map<string, Ruling>();
  if (addresses) for (const r of rulings) if (r.rule === "W-201" && addresses.get(r.claimId)) byAddress.set(addresses.get(r.claimId)!, r);
  const byRole = new Map<string, Ruling>();
  for (const r of rulings) {
    const m = r.said.match(/^(.+?) \S+…\S+ (?:\(.+\) )?holds /);
    if (r.rule === "W-201" && m && !byRole.has(m[1])) byRole.set(m[1], r);
  }
  for (const r of rulings) {
    if (r.rule !== "W-201" || r.verdict !== "holds") continue;
    const m = r.headline.match(/^Moved to declared (.+?) (\d{1,2} \w{3} \d{4})/);
    if (!m) continue;
    const own = addresses?.get(r.claimId);
    const row = (r.timeline ?? []).find((t) => t.change < 0 && t.counterpartyDeclared && t.counterparty && t.counterparty !== own);
    const dest = (row?.counterparty && byAddress.get(row.counterparty)) || byRole.get(m[1]);
    if (!dest || dest === r || dest.verdict === "holds" || dest.verdict === "cant_check" || dest.verdict === "under_review") continue;
    issues.push(`${r.claimId}: Holds via a move to ${m[1]}, but ${dest.claimId} rules ${dest.verdict} ("${dest.headline}"); re-ruled Changed since filing`);
    r.verdict = "changed";
    r.explanationRequested = false;
    r.headline = `Moved to declared ${m[1]} ${m[2]}; then ${dest.headline.replace(/^0 \S+ since [^;]+; /, "")}`;
    r.note = [r.note, `The receiving wallet's own ruling (${dest.claimId}) shows the tokens did not stay there; see it for the transactions.`].filter(Boolean).join(" ");
  }
  return { issues };
}
