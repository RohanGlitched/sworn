// examiner: rules every kept claim of a filing with the verifier schedule.
import { hashRulingObject } from "../lib/core/hash";
import { cg, cgPaths } from "../lib/core/cg";
import { Fetchers } from "../lib/core/fetchers";
import { REGISTRY } from "../lib/core/registry";
import { routeClaim, type VerifyCtx } from "../lib/core/verifiers";
import { VERDICT_WORD, type Claim, type FilingMeta, type Ruling, type RulingSet, type Verdict } from "../lib/core/types";
import { tgeDateFrom, type Block } from "../lib/core/filing";
import type { ClaimsFile } from "./reader";
import { log, runId, store } from "./context";

let prices: Record<string, number> | null = null;
async function priceOf(id: string): Promise<number | null> {
  if (!prices) {
    const r = await cg(cgPaths.simplePrice(REGISTRY.map((x) => x.coingeckoId).concat("solana")), "USD prices");
    prices = {};
    for (const [k, v] of Object.entries(r.data ?? {})) prices[k] = (v as any).usd;
    await log({ actor: "examiner", action: "priced every token in one call", reason: "USD size of every discrepancy (/simple/price)", outputs: `${Object.keys(prices).length} prices` });
  }
  return prices[id] ?? null;
}

export { tgeDateFrom };

function letters(i: number): string {
  let s = "";
  i++;
  while (i > 0) {
    const r = (i - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}

export function hashRuling(r: Ruling): string {
  return hashRulingObject(r as any);
}

export async function examineFiling(slug: string, opts: { fresh?: boolean; only?: string[] } = {}) {
  const meta = await store.readJSON<FilingMeta>("public", `filings/${slug}/meta.json`);
  const blocks = await store.readJSON<Block[]>("public", `filings/${slug}/blocks.json`);
  if (!meta || !blocks) throw new Error("Filing not ingested: " + slug);
  const claimsFile = await store.readJSON<ClaimsFile>("public", `claims/${meta.filingId}.json`);
  if (!claimsFile) throw new Error("No claims for " + slug);
  const prev = await store.readJSON<RulingSet>("public", `rulings/${meta.filingId}.json`);
  const fx = new Fetchers({ fresh: opts.fresh });
  const ctx: VerifyCtx = { meta, claims: claimsFile.kept, fx, priceUsd: await priceOf(meta.coingeckoId), tgeDate: tgeDateFrom(blocks), now: new Date() };

  const rulings: Ruling[] = [];
  const changes: string[] = [];
  for (const c of claimsFile.kept) {
    if (opts.only && !opts.only.includes(c.id)) continue;
    const v = routeClaim(c);
    let r: Ruling;
    try {
      const d = await v.run(c, ctx);
      r = { claimId: c.id, filingId: meta.filingId, slug, rule: v.code, ruleVersion: v.version, checkedAt: new Date().toISOString(), ...d };
    } catch (e) {
      const last = prev?.rulings.find((x) => x.claimId === c.id);
      r = last
        ? { ...last, error: "Not checked now: " + (e as Error).message + ". Showing the ruling from " + last.checkedAt + "." }
        : { claimId: c.id, filingId: meta.filingId, slug, rule: v.code, ruleVersion: v.version, verdict: "cant_check", headline: "Not checked now", said: c.quote, shows: "A source failed during this run.", explanationRequested: false, exhibits: [], checkedAt: new Date().toISOString(), error: (e as Error).message };
    }
    const before = prev?.rulings.find((x) => x.claimId === c.id);
    if (before && before.verdict !== r.verdict) changes.push(`${c.id}: ${VERDICT_WORD[before.verdict]} → ${VERDICT_WORD[r.verdict]} (${v.code})`);
    rulings.push(r);
  }
  // exhibit letters: one real sequence per ruling page
  let n = 0;
  for (const r of rulings) for (const e of r.exhibits) e.letter = letters(n++);
  for (const r of rulings) r.rulingHash = hashRuling(r);

  const counts = { holds: 0, differs: 0, breached: 0, changed: 0, doesnt_add_up: 0, cant_check: 0 } as Record<Verdict, number>;
  for (const r of rulings) counts[r.verdict]++;
  const mint = await fx.mint(meta.mint);
  const set: RulingSet = {
    filingId: meta.filingId,
    slug,
    ruledAt: new Date().toISOString(),
    runId,
    counts,
    rulings,
    struck: claimsFile.struck,
    priceUsd: ctx.priceUsd,
    supplyNow: mint.info?.supply ?? null,
    seal: prev?.seal ?? null,
  };
  if (prev) await store.writeJSON("public", `rulings/history/${meta.filingId}/${prev.ruledAt.replace(/[:.]/g, "-")}.json`, { ruledAt: prev.ruledAt, verdicts: prev.rulings.map((r) => [r.claimId, r.verdict, r.rulingHash]) });
  await store.writeJSON("public", `rulings/${meta.filingId}.json`, set);
  if (mint.info) await store.writeJSON("public", `snapshots/${meta.mint}/${new Date().toISOString().slice(0, 10)}.json`, { at: new Date().toISOString(), slot: mint.info.slot, supply: mint.info.supply, mintAuthority: mint.info.mintAuthority, freezeAuthority: mint.info.freezeAuthority, label: "Sworn's own daily snapshot" });

  const summary = (Object.entries(counts) as [Verdict, number][]).filter(([, k]) => k).map(([v, k]) => `${k} ${VERDICT_WORD[v]}`).join(", ");
  await log({
    actor: "examiner",
    action: `ruled ${rulings.length} claims`,
    reason: prev ? "examiner.full (daily 03:00 UTC + on new version)" : "first ruling of a new filing version",
    subject: slug,
    outputs: summary + (changes.length ? ` · changed: ${changes.join("; ")}` : ""),
  });
  return set;
}

export async function writeRegister() {
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  const notices = (await store.readJSON<any[]>("public", "notices.json")) ?? [];
  const rows = [];
  for (const m of index) {
    const set = await store.readJSON<RulingSet>("public", `rulings/${m.filingId}.json`);
    const claims = await store.readJSON<ClaimsFile>("public", `claims/${m.filingId}.json`);
    rows.push({
      meta: m,
      counts: set?.counts ?? null,
      strip: set?.rulings.map((r) => r.verdict) ?? [],
      ruledAt: set?.ruledAt ?? null,
      claims: claims?.kept.length ?? 0,
      struck: claims?.struck.length ?? 0,
      hasWallets: !!claims?.kept.some((c) => c.type === "declared_wallet"),
      openNotices: notices.filter((x) => x.slug === m.slug).length,
      priceUsd: set?.priceUsd ?? null,
      supplyNow: set?.supplyNow ?? null,
    });
  }
  await store.writeJSON("public", "register.json", { at: new Date().toISOString(), rows });
}
