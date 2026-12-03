// Counts rulings per rule version and which filings still hold a ruling made under a superseded rule version.
//   STORE_DRIVER=gcs GCS_BUCKET=... npx tsx scripts/stale-rulings.ts
import { store } from "../worker/context";
import { VERIFIERS } from "../lib/core/verifiers";
import type { FilingMeta, RulingSet } from "../lib/core/types";
import { staleRulings } from "../worker/hourly-plan";

async function main() {
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  const cur = new Map(VERIFIERS.map((v) => [v.code, v.version]));
  const byVersion: Record<string, number> = {};
  const stale: Record<string, string[]> = {};
  let total = 0;
  for (const m of index) {
    const set = await store.readJSON<RulingSet>("public", `rulings/${m.filingId}.json`);
    if (!set) continue;
    for (const r of set.rulings) {
      total++;
      const k = `${r.rule} v${r.ruleVersion}`;
      byVersion[k] = (byVersion[k] ?? 0) + 1;
    }
    const s = staleRulings(set.rulings, cur);
    if (s.length) stale[m.slug] = s.map((r) => `${r.claimId}:${r.rule}v${r.ruleVersion}<v${cur.get(r.rule)}`);
  }
  console.log(JSON.stringify({ rulings: total, staleFilings: Object.keys(stale).length, stale, byVersion: Object.fromEntries(Object.entries(byVersion).sort()) }, null, 1));
}
main();
