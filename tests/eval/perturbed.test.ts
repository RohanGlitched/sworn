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
  it("rules each one", { timeout: 2_400_000 }, async () => {
    loadEnv();
    const set = JSON.parse(readFileSync("eval/control-set.json", "utf8"));
    const out: any[] = [];
    // the real supply claims are re-ruled too, to see whether a rule change turns a true claim into Can't check
    const real = set.claims.filter((c: any) => c.group === "supply").map((c: any) => ({ id: c.claimId, slug: c.slug, basedOn: c.claimId, quote: c.quote, values: c.values, real: true }));
    // The examiner rules a filing's declared wallets first, because their histories are where recorded burns
    // are found and S-101 needs them. For the real supply claims below that depend on a burn, do the same here.
    const walletsFirst = new Set(["marinade", "gmt", "meteora", "doublezero"]);
    const shared = new Map<string, VerifyCtx>();
    const walletCap = new Set<string>();
    for (const p of [...set.perturbed, ...real]) {
      const meta = (await getMeta(p.slug))!;
      const claims = (await getClaims(meta.filingId))!;
      const orig = claims.kept.find((c) => c.id === p.basedOn)!;
      const c = p.real ? { ...orig } : { ...orig, id: p.id, quote: p.quote, values: p.values };
      let ctx: VerifyCtx = { meta, claims: claims.kept.map((k) => (k.id === orig.id ? c : k)), fx: new Fetchers({ fresh: false }), priceUsd: null, tgeDate: tgeDateFrom(await getBlocks(p.slug)), now: new Date(), text: filingAnswerText(await getBlocks(p.slug)) };
      if (p.real && walletsFirst.has(p.slug)) {
        if (!shared.has(p.slug)) {
          shared.set(p.slug, ctx);
          // the pass is capped at 10 minutes per filing; past that the claim is ruled on what was read so far
          const deadline = Date.now() + 600_000;
          for (const w of claims.kept.filter((k) => k.type === "declared_wallet")) {
            const left = deadline - Date.now();
            if (left <= 0) { console.log("wallet pass cut off at the 10 minute cap", p.slug); walletCap.add(p.slug); break; }
            try {
              let timer: any;
              const cap = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("wallet pass cut off at the 10 minute cap")), left); });
              try { await Promise.race([routeClaim(w).run(w, ctx), cap]); } finally { clearTimeout(timer); }
            } catch (e) {
              if (/10 minute cap/.test((e as Error).message)) { walletCap.add(p.slug); console.log("wallet pass cut off at the 10 minute cap", p.slug); break; }
              console.log("wallet pass failed", w.id, (e as Error).message.slice(0, 80));
            }
          }
        }
        ctx = shared.get(p.slug)!;
      }
      const v = routeClaim(c);
      try {
        const d = await v.run(c, ctx);
        out.push({ id: p.id, basedOn: p.basedOn, rule: v.code, ruleVersion: v.version, real: !!p.real, walletPassCapped: walletCap.has(p.slug) || undefined, verdict: d.verdict, headline: d.headline, shows: d.shows, exhibits: d.exhibits.map((e) => ({ source: e.source, label: e.label, url: e.url ?? null, sha256: e.sha256 ?? null })) });
      } catch (e) {
        out.push({ id: p.id, basedOn: p.basedOn, rule: v.code, error: (e as Error).message.slice(0, 200) });
      }
      console.log(p.id, out[out.length - 1].verdict ?? out[out.length - 1].error, out[out.length - 1].headline ?? "");
    }
    mkdirSync("data/state/eval-work", { recursive: true });
    writeFileSync(path.join("data/state/eval-work", "sworn-perturbed.json"), JSON.stringify({ at: new Date().toISOString(), results: out }, null, 1));
    expect(out.length).toBe(set.perturbed.length + real.length);
  });
});
