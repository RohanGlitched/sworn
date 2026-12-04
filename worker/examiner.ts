// examiner: rules every kept claim of a filing with the verifier schedule, then adds the
// Coingecko-decided findings that are not claims of the filing (undeclared large holders,
// declared non-circulating wallets vs Coingecko's supply breakdown).
import { evidenceRootOf, hashRulingObject } from "../lib/core/hash";
import { getPublicIds } from "../lib/core/pubids";
import { ensurePublicIds } from "./publish";
import { DeadlineError } from "../lib/core/deadline";
import { asksExplanation } from "../lib/core/publication";
import { cg, cgPaths } from "../lib/core/cg";
import { Fetchers } from "../lib/core/fetchers";
import { REGISTRY } from "../lib/core/registry";
import { declaredOwners, holdingOf, routeClaim, type FilingContext, type VerifyCtx } from "../lib/core/verifiers";
import { fmt, fmtCompact, fmtUsd, nOf, plural } from "../lib/core/numbers";
import { short, SYSTEM_PROGRAM, SQUADS_V4_PROGRAM } from "../lib/core/rpc";
import { squadsVault } from "../lib/core/fetchers";
import { VERDICT_WORD, zeroCounts, type Claim, type FilingMeta, type Findings, type Ruling, type RulingSet, type Verdict } from "../lib/core/types";
import { filingAnswerText, tgeDateFrom, type Block } from "../lib/core/filing";
import { postGuard } from "../lib/extract/guard";
import { consistencyPass } from "../lib/core/consistency";
import type { ClaimsFile } from "./reader";
import { log, runId, store } from "./context";
import { publishSet, readFull } from "./publish";
import { criticPass } from "./critic";

export const DEVNET_RPC = () => process.env.DEMO_RPC_URL || process.env.NOTARY_RPC_URL || "https://api.devnet.solana.com";

let prices: Record<string, number> | null = null;
async function priceOf(id: string): Promise<number | null> {
  if (!prices) {
    const ids = [...new Set(REGISTRY.filter((x) => !x.demo).map((x) => x.coingeckoId).concat("solana"))];
    const r = await cg(cgPaths.simplePrice(ids), "USD prices");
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
  return hashRulingObject(r as any, getPublicIds());
}

export function fetchersFor(meta: FilingMeta, fresh?: boolean) {
  return meta.cluster === "devnet" ? new Fetchers({ fresh, rpcUrl: DEVNET_RPC(), noCg: true }) : new Fetchers({ fresh });
}

export async function contextFor(slug: string): Promise<FilingContext | null> {
  return store.readJSON<FilingContext>("public", `context/${slug}.json`);
}

/** Which sources a verdict rested on, where the verifier didn't say. */
export function decidedByOf(r: Ruling): NonNullable<Ruling["decidedBy"]> {
  if (r.decidedBy?.length) return r.decidedBy;
  if (r.verdict === "cant_check") return [];
  const cgOk = r.exhibits.some((e) => e.source === "coingecko" && (!e.status || e.status < 300));
  const cgRules = new Set(["S-102", "S-104", "S-105", "W-202", "W-203", "B-601"]);
  if (cgRules.has(r.rule) && cgOk) return r.rule === "W-203" ? ["chain", "coingecko"] : ["coingecko"];
  if (r.rule === "S-101" && /^Coingecko lists/.test(r.headline)) return ["coingecko"];
  if (["A-301", "A-302", "A-303", "V-401", "M-501"].includes(r.rule)) return ["filing"];
  return ["chain"];
}

/** Rulings of the run that are staged until the seal confirms (state area, never public). */
const STAGED = "staged/index.json";
export async function stagedIds(): Promise<string[]> {
  return (await store.readJSON<string[]>("state", STAGED)) ?? [];
}

export async function examineFiling(slug: string, opts: { fresh?: boolean; only?: string[]; trigger?: string; stage?: boolean } = {}) {
  await ensurePublicIds(); // rulings are hashed over their public form
  const meta = await store.readJSON<FilingMeta>("public", `filings/${slug}/meta.json`);
  const blocks = await store.readJSON<Block[]>("public", `filings/${slug}/blocks.json`);
  if (!meta || !blocks) throw new Error("Filing not ingested: " + slug);
  const claimsFile = await store.readJSON<ClaimsFile>("public", `claims/${meta.filingId}.json`);
  if (!claimsFile) throw new Error("No claims for " + slug);
  // G8: empty schedules and repeated statements are struck with the reason
  const g8 = postGuard(claimsFile.kept);
  if (g8.struck.length) {
    claimsFile.kept = g8.kept;
    claimsFile.struck = [...claimsFile.struck, ...g8.struck];
    claimsFile.stats = { ...claimsFile.stats, kept: g8.kept.length, struck: claimsFile.struck.length };
    await store.writeJSON("public", `claims/${meta.filingId}.json`, claimsFile);
    await log({ actor: "guard", action: `struck ${g8.struck.length} claim${g8.struck.length === 1 ? "" : "s"} under G8`, reason: "G8: a schedule must state an amount, cliff or length; one statement is ruled once", subject: slug, outputs: g8.struck.map((c) => c.id).join(", ") });
  }
  const prev = (opts.stage ? await store.readJSON<RulingSet>("state", `staged/rulings/${meta.filingId}.json`) : null) ?? (await readFull(meta.filingId));
  const fx = fetchersFor(meta, opts.fresh);
  const ctx: VerifyCtx = {
    meta,
    claims: claimsFile.kept,
    fx,
    priceUsd: meta.demo ? null : await priceOf(meta.coingeckoId),
    tgeDate: tgeDateFrom(blocks),
    now: new Date(),
    context: await contextFor(slug),
    text: filingAnswerText(blocks),
  };

  const byId = new Map<string, Ruling>();
  // Wallet claims first: their histories find the burns the supply rules then use.
  const order = [...claimsFile.kept].sort((a, b) => Number(b.type === "declared_wallet") - Number(a.type === "declared_wallet"));
  for (const c of order) {
    if (opts.only && !opts.only.includes(c.id)) {
      const kept = prev?.rulings.find((x) => x.claimId === c.id);
      if (kept) byId.set(c.id, kept);
      continue;
    }
    const v = routeClaim(c);
    let r: Ruling;
    try {
      const d = await v.run(c, ctx);
      r = { claimId: c.id, filingId: meta.filingId, slug, rule: v.code, ruleVersion: v.version, checkedAt: new Date().toISOString(), ...d };
    } catch (e) {
      if (e instanceof DeadlineError) throw e; // the job's time is up: stop, keep what the last run published
      const last = prev?.rulings.find((x) => x.claimId === c.id);
      r = last
        ? { ...last, error: "Not checked at this run: a source failed. Showing the ruling from " + last.checkedAt + "." }
        : { claimId: c.id, filingId: meta.filingId, slug, rule: v.code, ruleVersion: v.version, verdict: "cant_check", headline: "Not checked at this run", said: c.quote, shows: "A source failed during this run; the ruling will be made at the next run.", explanationRequested: false, exhibits: [], checkedAt: new Date().toISOString(), error: (e as Error).message };
    }
    byId.set(c.id, r);
  }
  const rulings: Ruling[] = claimsFile.kept.map((c) => byId.get(c.id)).filter(Boolean) as Ruling[];
  // Rulings on one filing may not contradict each other about the same tokens.
  const addrs = new Map(claimsFile.kept.filter((c) => c.values.address).map((c) => [c.id, c.values.address!] as [string, string]));
  const cons = consistencyPass(rulings, addrs);
  // verdict changes are diffed after the consistency pass, so a re-ruling by the pass is logged too
  const changes: string[] = [];
  for (const r of rulings) {
    const before = prev?.rulings.find((x) => x.claimId === r.claimId);
    if (before && before.verdict !== r.verdict) changes.push(`${r.claimId}: ${VERDICT_WORD[before.verdict]} → ${VERDICT_WORD[r.verdict]} (${r.rule})`);
  }
  if (cons.issues.length) await log({ actor: "examiner", action: `consistency pass: ${cons.issues.length} issue${cons.issues.length === 1 ? "" : "s"} fixed`, reason: "rule: rulings on the same filing may not contradict each other", subject: slug, outputs: cons.issues.join(" · ").slice(0, 900) });
  for (const r of rulings) if (!r.decidedBy) r.decidedBy = decidedByOf(r);
  // Findings decided by Coingecko's data come first, so the C-102 ruling is lettered, hashed and sealed with the rest.
  const findings = meta.demo ? undefined : await findingsFor(ctx, claimsFile.kept).catch(() => undefined);
  const cg102 = findings?.nonCirculating ? c102Ruling(findings.nonCirculating, meta, ctx) : null;
  if (cg102) rulings.push(cg102);
  for (const r of rulings) if ((r.rule === "S-102" || r.rule === "S-104") && (r.decidedBy ?? []).includes("coingecko")) r.note = [r.note, CIRCULARITY_NOTE].filter(Boolean).join(" ");
  // exhibit letters: one real sequence per ruling page
  let n = 0;
  for (const r of rulings) for (const e of r.exhibits) e.letter = letters(n++);
  for (const r of rulings) {
    // verifiers relabel the exhibits they keep; the manifest keeps its own name
    for (const e of r.exhibits) if (e.manifest) e.label = "Every transfer page read (manifest of response hashes)";
    const cgAt = r.exhibits.filter((e) => e.source === "coingecko" && e.status && e.status < 300).map((e) => e.at).sort().pop();
    if (cgAt) r.cgAsOf = cgAt;
    r.evidenceRoot = evidenceRootOf(r.exhibits);
    r.rulingHash = hashRuling(r);
  }

  const counts = zeroCounts();
  for (const r of rulings) counts[r.verdict]++;
  const mint = await fx.mint(meta.mint);
  const set: RulingSet & { classes?: Record<string, number> } = {
    filingId: meta.filingId,
    slug,
    ruledAt: new Date().toISOString(),
    runId,
    counts,
    classes: classCounts(rulings),
    rulings,
    struck: claimsFile.struck,
    priceUsd: ctx.priceUsd,
    supplyNow: mint.info?.supply ?? null,
    seal: prev?.seal ?? null,
    findings,
  };
  if (opts.stage) {
    // Held back until the seal over the whole register confirms (notary.sealAndPublish).
    await store.writeJSON("state", `staged/rulings/${meta.filingId}.json`, set);
    const ids = await stagedIds();
    if (!ids.includes(meta.filingId)) await store.writeJSON("state", STAGED, [...ids, meta.filingId]);
  } else {
    await publishSet(set, { history: true });
  }
  // The second read: new or changed non-Holds verdicts and findings are re-read by another model call. It gets copies, runs after
  // publication and cannot change a verdict; its cap is per UTC day (worker/critic.ts).
  if (!meta.demo && !opts.stage) await criticPass(slug, rulings, claimsFile.kept, new Map((prev?.rulings ?? []).map((x) => [x.claimId, x] as [string, Ruling | undefined])));
  if (mint.info) await store.writeJSON("public", `snapshots/${meta.mint}/${new Date().toISOString().slice(0, 10)}.json`, { at: new Date().toISOString(), slot: mint.info.slot, supply: mint.info.supply, mintAuthority: mint.info.mintAuthority, freezeAuthority: mint.info.freezeAuthority, label: "Sworn's own daily snapshot" });

  const summary = (Object.entries(counts) as [Verdict, number][]).filter(([, k]) => k).map(([v, k]) => `${k} ${VERDICT_WORD[v]}`).join(", ");
  await log({
    actor: "examiner",
    action: `ruled ${opts.only ? opts.only.length + " of " + nOf(rulings.length, "claim") : nOf(rulings.length, "claim")}`,
    reason: opts.trigger ?? (prev ? "trigger: manual (CLI)" : "first ruling of a new filing version"),
    subject: slug,
    outputs: summary + (findings?.topHolders?.undeclared.length ? ` · ${findings.topHolders.undeclared.length} large holders not named in the filing` : "") + (changes.length ? ` · changed: ${changes.join("; ")}` : ""),
  });
  return set;
}

/** Coingecko's circulating supply is itself reported by the issuer or its team, so a Holds on it is "Coingecko repeats the filing", not an independent measurement. */
export const CIRCULARITY_NOTE = "Coingecko's circulating figure is itself reported by the issuer, so this checks the filing against Coingecko, not against the chain.";

/**
 * C-102 as a sealed ruling: Coingecko's implied non-circulating supply (total minus circulating)
 * against the on-chain sum of the wallets the filing declares as locked, team, treasury or reserve.
 * It rules on Coingecko's data, not on a claim of the filing: it has no claim, so no notice is ever
 * filed against the issuer for it. Only Holds (Coingecko agrees) and Differs (Coingecko says no)
 * are sealed; a Can't check stays a finding on the filing page.
 */
export function c102Ruling(nc: NonNullable<Findings["nonCirculating"]>, meta: FilingMeta, ctx: VerifyCtx): Ruling | null {
  if (nc.verdict !== "holds" && nc.verdict !== "differs") return null;
  const n = nc.wallets?.length ?? 0;
  return {
    claimId: `${meta.slug}-cg102`,
    filingId: meta.filingId,
    slug: meta.slug,
    rule: "C-102",
    ruleVersion: 1,
    basis: "coingecko_data",
    verdict: nc.verdict,
    headline: nc.headline,
    said: `The filing declares ${n} wallet${n === 1 ? "" : "s"} as locked, team, treasury or reserve (tokens a data provider counts as not circulating).`,
    shows: `${nc.shows} ${CIRCULARITY_NOTE}`,
    note: "A check on Coingecko's data, not a claim of the filing: a Differs here is a data-quality finding for Coingecko, never a notice against the issuer.",
    tolerance: "2% of supply",
    delta: nc.gap !== null && nc.gap !== undefined ? { tokens: nc.gap, percent: nc.gapPercentOfSupply ?? undefined, usd: nc.gapUsd ?? undefined } : undefined,
    explanationRequested: false,
    exhibits: nc.exhibits,
    decidedBy: ["chain", "coingecko"],
    checkedAt: new Date().toISOString(),
  };
}

export function classCounts(rulings: Ruling[]) {
  const c = { substantiveHolds: 0, identity: 0, existence: 0, coingecko: 0 };
  for (const r of rulings) {
    if ((r.decidedBy ?? decidedByOf(r)).includes("coingecko")) c.coingecko++;
    if (r.class === "existence") c.existence++;
    else if (r.verdict === "holds" && r.class === "identity") c.identity++;
    else if (r.verdict === "holds") c.substantiveHolds++;
  }
  return c;
}

/** Declared wallets whose tokens a data provider would count as not circulating. */
const NOT_CIRCULATING = /team|investor|contributor|advisor|treasury|reserve|foundation|lock|vest|ecosystem|community|dao|grant|unissued|unallocated|cold|insider/i;
const CIRCULATING = /liquidity|market ?mak|\bmm\b|buy ?-?back|exchange|pool|airdrop distributor|hot wallet/i;

/**
 * Findings decided by Coingecko that are not claims of the filing:
 *  - top_holders: large holders the filing doesn't name (an explanation is requested only for
 *    plain wallets of 1% or more with no Coingecko label; program-owned accounts are pools or vaults)
 *  - the declared wallets with their balances now (token accounts, Squads vaults and owners each
 *    resolved the way W-201 resolves them), beside Coingecko's supply breakdown when it has one
 *  - C-102: Coingecko's implied non-circulating supply (total − circulating) against the on-chain
 *    sum of the wallets the filing declares as locked, team, treasury or reserve
 *  - Coingecko's total supply against the chain's (a data-quality note for Coingecko)
 */
async function findingsFor(ctx: VerifyCtx, claims: Claim[]): Promise<Findings> {
  const out: Findings = {};
  const declared = await declaredOwners(ctx);
  const top = await ctx.fx.cgTopHolders(ctx.meta.mint);
  if (top.ok) {
    const holders = (top.data?.data?.attributes?.holders ?? []) as any[];
    const undeclared: NonNullable<Findings["topHolders"]>["undeclared"] = [];
    let declaredInTop = 0;
    for (const h of holders.slice(0, 20)) {
      const pct = Number(h.percentage);
      if (declared.has(h.address)) {
        declaredInTop++;
        continue;
      }
      if (pct < 1) continue;
      const acc = await ctx.fx.account(h.address);
      const plain = acc.owner === SYSTEM_PROGRAM;
      (undeclared as any[]).push({ rank: h.rank, address: h.address, label: h.label ?? null, amount: Number(h.amount), percent: pct, usd: h.value ? Number(h.value) : undefined, owner: acc.owner, ask: plain && !h.label });
    }
    out.topHolders = { at: top.exhibit.at, exhibit: { ...top.exhibit, label: "Top holders (Coingecko)" }, undeclared, declaredInTop, checked: Math.min(20, holders.length) };
  }
  // Every declared wallet, balance resolved like W-201 (a token account, a Squads vault, an owner).
  const seen = new Set<string>();
  const wallets = claims.filter((c) => (c.type === "declared_wallet" || c.type === "wallet_lock") && c.values.address && c.values.address !== ctx.meta.mint && !seen.has(c.values.address) && seen.add(c.values.address));
  const rows: { address: string; role: string; balance: number | null; counts: boolean }[] = [];
  const holders = new Set<string>(); // two declared addresses that resolve to one holder count once
  for (const w of wallets) {
    const h = await holdingOf(w.values.address!, ctx).catch(() => null);
    const role = w.values.role ?? w.subject ?? "declared wallet";
    if (h) {
      if (holders.has(h.holder)) continue;
      holders.add(h.holder);
    }
    rows.push({ address: w.values.address!, role, balance: h ? h.balance : null, counts: NOT_CIRCULATING.test(role) && !CIRCULATING.test(role) });
  }
  const coin = await ctx.fx.cgCoin(ctx.meta.coingeckoId);
  const md = coin.data?.market_data;
  const cgTotal = md?.total_supply != null ? Number(md.total_supply) : null;
  const cgCirc = md?.circulating_supply != null ? Number(md.circulating_supply) : null;
  const implied = cgTotal !== null && cgCirc !== null ? cgTotal - cgCirc : null;
  const sb = await ctx.fx.cgSupply(ctx.meta.coingeckoId);
  if (rows.length) {
    const d = sb.ok ? sb.data ?? {} : {};
    out.supplyBreakdown = {
      at: (sb.ok ? sb.exhibit : coin.exhibit).at,
      exhibit: sb.ok ? { ...sb.exhibit, label: "Supply breakdown (Coingecko)" } : { ...coin.exhibit, label: "Coin record (Coingecko): total and circulating supply" },
      cgWallets: Array.isArray(d.non_circulating_wallets) ? d.non_circulating_wallets.length : 0,
      declared: rows.map(({ address, role, balance }) => ({ address, role, balance })),
      cgNonCirculating: d.supply_data?.non_circulating_supply ?? null,
      declaredSum: rows.reduce((s, r) => s + (r.balance ?? 0), 0),
      cgCirculating: cgCirc,
      cgTotal,
      impliedNonCirculating: implied,
    };
  }
  // C-102
  const counted = rows.filter((r) => r.counts);
  if (counted.length && coin.ok) {
    const sum = counted.reduce((s, r) => s + (r.balance ?? 0), 0);
    const unread = counted.filter((r) => r.balance === null).length;
    const mint = await ctx.fx.mint(ctx.meta.mint);
    const supply = mint.info?.supply ?? cgTotal;
    const T = ctx.meta.ticker;
    const exhibits = [{ ...coin.exhibit, label: "Coin record (Coingecko): total and circulating supply" }, mint.exhibit];
    if (implied === null || !supply || unread) {
      out.nonCirculating = { at: coin.exhibit.at, rule: "C-102", verdict: "cant_check", headline: implied === null ? "Coingecko gives no total or circulating supply" : "A declared wallet's balance can't be read now", shows: implied === null ? "Coingecko's coin record has no total or circulating supply for this token, so its non-circulating figure can't be implied." : counted.length === 1 ? "The one declared wallet could not be read at this run." : `${unread} of the ${counted.length} declared wallets could not be read at this run.`, cgTotal, cgCirculating: cgCirc, impliedNonCirculating: implied, declaredSum: sum, wallets: counted.map(({ address, role, balance }) => ({ address, role, balance })), gap: null, gapPercentOfSupply: null, gapUsd: null, exhibits };
    } else {
      const gap = implied - sum;
      const gapPct = (gap / supply) * 100;
      const gapUsd = ctx.priceUsd ? Math.abs(gap) * ctx.priceUsd : null;
      // One-sided. Only "the declared wallets hold MORE than Coingecko counts as not circulating"
      // is a finding about Coingecko's data (it may count locked tokens as circulating). The other
      // direction (Coingecko counts more as not circulating than the filing declares) is just
      // allocations the filing doesn't declare: nothing to report, never a Differs. The gap is a
      // share of supply in both directions.
      const overDeclared = gap < 0;
      const big = Math.abs(gapPct) > 2 && (gapUsd === null || gapUsd > 50_000);
      const differs = overDeclared && big;
      const undeclared = !overDeclared && big;
      const one = counted.length === 1;
      const who = `${nOf(counted.length, "wallet")} this filing declares as locked, team, treasury or reserve`;
      out.nonCirculating = {
        at: coin.exhibit.at,
        rule: "C-102",
        verdict: differs ? "differs" : undeclared ? "cant_check" : "holds",
        headline: differs ? `Coingecko implies ${fmtCompact(implied)} not circulating; ${one ? "the declared wallet holds" : "declared wallets hold"} ${fmtCompact(sum)}` : undeclared ? `Coingecko counts ${fmtCompact(implied)} as not circulating; the filing declares ${one ? "a wallet" : "wallets"} holding ${fmtCompact(sum)}` : `Coingecko's ${fmtCompact(implied)} not circulating matches the declared ${one ? "wallet's" : "wallets'"} ${fmtCompact(sum)}`,
        shows: `Coingecko lists ${fmt(cgTotal)} ${T} total and ${fmt(cgCirc)} circulating, so ${fmt(implied)} not circulating. The ${who} ${plural(counted.length, "holds", "hold")} ${fmt(sum)} ${T} on chain now. The gap is ${fmt(Math.abs(gap))} ${T} (${Math.abs(gapPct).toFixed(2)}% of supply${gapUsd !== null ? `, about ${fmtUsd(gapUsd)}` : ""}). ${differs ? (one ? "The declared wallet holds more than Coingecko counts as not circulating: Coingecko may count some of its tokens as circulating." : "The declared wallets hold more than Coingecko counts as not circulating: Coingecko may count some of their tokens as circulating.") : undeclared ? "Coingecko counts more as not circulating than the filing declares: the rest is allocations the filing does not declare as wallets, which is not a difference and not reported as one." : "Within 2% of supply."}`,
        cgTotal,
        cgCirculating: cgCirc,
        impliedNonCirculating: implied,
        declaredSum: sum,
        wallets: counted.map(({ address, role, balance }) => ({ address, role, balance })),
        gap,
        gapPercentOfSupply: gapPct,
        gapUsd,
        exhibits,
      };
    }
  }
  // Coingecko's total supply against the chain's
  if (coin.ok) {
    const mint = await ctx.fx.mint(ctx.meta.mint);
    const chain = mint.info?.supply ?? null;
    const platforms = Object.keys((coin.data?.platforms ?? {}) as Record<string, string>).filter(Boolean);
    const multichain = platforms.length > 1 || !!ctx.context?.multichain;
    out.cgVsChain = { at: coin.exhibit.at, platforms, multichain, chainSupply: chain, cgTotal, cgCirculating: cgCirc, totalGapPercent: chain && cgTotal !== null ? ((cgTotal - chain) / chain) * 100 : null, exhibits: [{ ...coin.exhibit, label: "Coin record (Coingecko)" }, mint.exhibit] };
  }
  return out;
}

export async function writeRegister() {
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  const notices = (await store.readJSON<any[]>("public", "notices.json")) ?? [];
  const rows = [];
  const providers: any[] = [];
  const feed: any[] = [];
  for (const m of index) {
    const set = await store.readJSON<RulingSet & { classes?: Record<string, number> }>("public", `rulings/${m.filingId}.json`);
    const claims = await store.readJSON<ClaimsFile>("public", `claims/${m.filingId}.json`);
    rows.push({
      meta: m,
      counts: set?.counts ?? null,
      classes: set?.classes ?? (set ? classCounts(set.rulings) : null),
      strip: set?.rulings.map((r) => r.verdict) ?? [],
      ruledAt: set?.ruledAt ?? null,
      claims: claims?.kept.length ?? 0,
      struck: claims?.struck.length ?? 0,
      hasWallets: !!claims?.kept.some((c) => c.type === "declared_wallet"),
      openNotices: notices.filter((x) => x.slug === m.slug && !x.demo && (x.status ?? "open") === "open").length,
      undeclaredHolders: set?.findings?.topHolders?.undeclared.filter((u: any) => u.ask).length ?? 0,
      priceUsd: set?.priceUsd ?? null,
      supplyNow: set?.supplyNow ?? null,
    });
    const sb = set?.findings?.supplyBreakdown;
    const nc = set?.findings?.nonCirculating;
    if (sb)
      providers.push({
        slug: m.slug,
        issuer: m.issuer,
        ticker: m.ticker,
        coingeckoId: m.coingeckoId,
        filedDate: m.filedDate,
        at: sb.at,
        declared: sb.declared,
        declaredSum: sb.declaredSum,
        cgTotal: sb.cgTotal ?? null,
        cgCirculating: sb.cgCirculating ?? null,
        impliedNonCirculating: sb.impliedNonCirculating ?? null,
        cgBreakdownWallets: sb.cgWallets,
        cgBreakdownNonCirculating: sb.cgNonCirculating,
        c102: nc ? { verdict: nc.verdict, declaredNonCirculating: nc.declaredSum, gap: nc.gap, gapPercentOfSupply: nc.gapPercentOfSupply, gapUsd: nc.gapUsd } : null,
      });
    const vs = set?.findings?.cgVsChain;
    const exs = (list: { label: string; url?: string; method?: string; at: string; sha256?: string }[]) => list.map((e) => ({ label: e.label, url: e.url, method: e.method, at: e.at, sha256: e.sha256 }));
    const base = { slug: m.slug, issuer: m.issuer, ticker: m.ticker, coingeckoId: m.coingeckoId };
    if (nc?.verdict === "differs") {
      // clean: every declared wallet was read, and Coingecko's total and circulating figures were both present
      const clean = nc.declaredSum > 0 && nc.cgTotal !== null && nc.cgCirculating !== null && nc.wallets.every((w) => w.balance !== null);
      feed.push({ kind: "non_circulating", ...base, rule: "C-102", at: nc.at, cgAsOf: nc.at, headline: nc.headline, detail: nc.shows, coingecko: nc.impliedNonCirculating, chain: nc.declaredSum, gapPercentOfSupply: nc.gapPercentOfSupply, gapUsd: nc.gapUsd, clean, caveat: CIRCULARITY_NOTE, exhibits: exs(nc.exhibits) });
    }
    if (vs && vs.totalGapPercent !== null && Math.abs(vs.totalGapPercent) > 1) {
      const gapUsd = set?.priceUsd && vs.cgTotal !== null && vs.chainSupply !== null ? Math.abs(vs.cgTotal - vs.chainSupply) * set.priceUsd : null;
      if (vs.multichain) {
        // Coingecko's total_supply counts every chain; the mint is one of them. Kept as a caveated row, never as a finding.
        const chains = (vs.platforms ?? []).join(", ");
        feed.push({ kind: "total_supply", ...base, at: vs.at, cgAsOf: vs.at, headline: `Coingecko total supply ${fmtCompact(vs.cgTotal)} counts ${(vs.platforms ?? []).length || "several"} chains; the Solana mint holds ${fmtCompact(vs.chainSupply)}`, detail: `Not compared: Coingecko lists ${m.ticker} on ${chains || "more than one chain"}, and its total_supply of ${fmt(vs.cgTotal)} counts all of them. The Solana mint's supply is ${fmt(vs.chainSupply)}. The difference is expected and is not a data error.`, coingecko: vs.cgTotal, chain: vs.chainSupply, gapPercentOfSupply: null, gapUsd: null, clean: false, caveat: "multichain: compared with the Solana mint only", exhibits: exs(vs.exhibits) });
      } else {
        feed.push({ kind: "total_supply", ...base, at: vs.at, cgAsOf: vs.at, headline: `Coingecko total supply ${fmtCompact(vs.cgTotal)} vs ${fmtCompact(vs.chainSupply)} on chain`, detail: `Coingecko's total_supply is ${fmt(vs.cgTotal)} ${m.ticker}; the mint's supply on Solana mainnet is ${fmt(vs.chainSupply)} (${vs.totalGapPercent > 0 ? "+" : ""}${vs.totalGapPercent.toFixed(2)}%). Coingecko lists this coin on Solana only, so the two figures are for the same token. A burn or mint the aggregator has not picked up is a likely cause.`, coingecko: vs.cgTotal, chain: vs.chainSupply, gapPercentOfSupply: vs.totalGapPercent, gapUsd, clean: (vs.platforms ?? []).length === 1 && vs.chainSupply !== null && vs.cgTotal !== null, exhibits: exs(vs.exhibits) });
      }
    }
    for (const r of set?.rulings ?? [])
      if (r.rule === "S-102" && r.verdict !== "under_review" && !asksExplanation(r) && /Coingecko's market cap ÷ price/.test(r.shows) && r.delta?.percent !== undefined && Math.abs(r.delta.percent) > 2)
        feed.push({ kind: "circulating_history", ...base, at: r.checkedAt, cgAsOf: r.cgAsOf ?? r.checkedAt, claimId: r.claimId, headline: r.headline, detail: r.shows, coingecko: null, chain: null, gapPercentOfSupply: r.delta.percent, gapUsd: r.delta.usd ?? null, clean: false, caveat: CIRCULARITY_NOTE, exhibits: exs(r.exhibits) });
  }
  const seal = await store.readJSON<any>("public", "seals/latest.json");
  await store.writeJSON("public", "register.json", { at: new Date().toISOString(), rows });
  await store.writeJSON("public", "declared-wallets.json", {
    at: new Date().toISOString(),
    note: "Every wallet each filing declares, with its balance read from Solana mainnet now (token accounts, Squads vaults and owners resolved), beside Coingecko's total and circulating supply and, where Coingecko publishes one, its supply breakdown. c102 compares Coingecko's implied non-circulating supply with the declared locked, team, treasury and reserve wallets.",
    coverage: { filings: providers.length, withCgBreakdown: providers.filter((p: any) => p.cgBreakdownWallets > 0 || (p.cgBreakdownNonCirculating ?? 0) > 0).length },
    rows: providers,
  });
  await store.writeJSON("public", "coingecko-discrepancies.json", {
    at: new Date().toISOString(),
    note: "Where Coingecko's figures and the Solana chain (or the declared wallets read on chain) disagree, with the calls that show it. A data-quality feed for Coingecko: none of these is a finding about the issuer. `clean` is true only for a like-for-like comparison (every declared wallet read; a token Coingecko lists on Solana alone); a coin Coingecko lists on several chains is kept with a caveat and clean false. Coingecko's circulating supply is itself reported by the issuer, which the caveat field says where it applies.",
    seal: seal ? { id: seal.id, root: seal.root, tx: seal.tx, cluster: seal.cluster } : null,
    summary: { filingsChecked: providers.length, rows: feed.length, clean: feed.filter((f) => f.clean).length, caveated: feed.filter((f) => !f.clean).length },
    rows: feed,
  });
}

export { short };
