// Runs Sworn's real verifiers on the control set's synthetic (perturbed) claims against live Solana
// and Coingecko, and writes data/state/eval-work/sworn-perturbed.json for scripts/eval-control.mjs.
// Off by default: EVAL=1 node node_modules/vitest/vitest.mjs run tests/eval
// A perturbed claim is a real public claim with one figure or one authority statement changed, so it is false
// by construction. It skips the reader and the guard (the quote is edited consistently); it tests the rule engine.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { loadEnv } from "../../lib/core/env";
import { Fetchers } from "../../lib/core/fetchers";
import { routeClaim, type VerifyCtx } from "../../lib/core/verifiers";
import { tgeDateFrom, filingAnswerText } from "../../lib/core/filing";
import { getBlocks, getClaims, getMeta } from "../../lib/server/data";

const on = !!process.env.EVAL;
describe.skipIf(!on)("perturbed claims through the verifiers", () => {
  it("rules each one", { timeout: 600_000 }, async () => {
    loadEnv();
    const set = JSON.parse(readFileSync("eval/control-set.json", "utf8"));
    const out: any[] = [];
    for (const p of set.perturbed) {
      const meta = (await getMeta(p.slug))!;
      const claims = (await getClaims(meta.filingId))!;
      const orig = claims.kept.find((c) => c.id === p.basedOn)!;
      const c = { ...orig, id: p.id, quote: p.quote, values: p.values };
      const ctx: VerifyCtx = { meta, claims: claims.kept.map((k) => (k.id === orig.id ? c : k)), fx: new Fetchers({ fresh: false }), priceUsd: null, tgeDate: tgeDateFrom(await getBlocks(p.slug)), now: new Date(), text: filingAnswerText(await getBlocks(p.slug)) };
      const v = routeClaim(c);
      try {
        const d = await v.run(c, ctx);
        out.push({ id: p.id, basedOn: p.basedOn, rule: v.code, ruleVersion: v.version, verdict: d.verdict, headline: d.headline, shows: d.shows, exhibits: d.exhibits.map((e) => ({ source: e.source, label: e.label, url: e.url ?? null, sha256: e.sha256 ?? null })) });
      } catch (e) {
        out.push({ id: p.id, basedOn: p.basedOn, rule: v.code, error: (e as Error).message.slice(0, 200) });
      }
      console.log(p.id, out[out.length - 1].verdict ?? out[out.length - 1].error, out[out.length - 1].headline ?? "");
    }
    mkdirSync("data/state/eval-work", { recursive: true });
    writeFileSync(path.join("data/state/eval-work", "sworn-perturbed.json"), JSON.stringify({ at: new Date().toISOString(), results: out }, null, 1));
    expect(out.length).toBe(set.perturbed.length);
  });
});
