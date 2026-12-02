// examiner: rules every kept claim of a filing with the verifier schedule, then adds the
// Coingecko-decided findings that are not claims of the filing (undeclared large holders,
// declared non-circulating wallets vs Coingecko's supply breakdown).
import { hashRulingObject } from "../lib/core/hash";
import { cg, cgPaths } from "../lib/core/cg";
import { Fetchers } from "../lib/core/fetchers";
import { REGISTRY } from "../lib/core/registry";
import { declaredOwners, routeClaim, type FilingContext, type VerifyCtx } from "../lib/core/verifiers";
import { short, SYSTEM_PROGRAM, SQUADS_V4_PROGRAM } from "../lib/core/rpc";
import { squadsVault } from "../lib/core/fetchers";
import { VERDICT_WORD, type Claim, type FilingMeta, type Findings, type Ruling, type RulingSet, type Verdict } from "../lib/core/types";
import { filingAnswerText, tgeDateFrom, type Block } from "../lib/core/filing";
import type { ClaimsFile } from "./reader";
import { log, runId, store } from "./context";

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
  return hashRulingObject(r as any);
}

export function fetchersFor(meta: FilingMeta, fresh?: boolean) {
  return meta.cluster === "devnet" ? new Fetchers({ fresh, rpcUrl: DEVNET_RPC(), noCg: true }) : new Fetchers({ fresh });
}

export async function contextFor(slug: string): Promise<FilingContext | null> {
  return store.readJSON<FilingContext>("public", `context/${slug}.json`);
}

export async function examineFiling(slug: string, opts: { fresh?: boolean; only?: string[]; trigger?: string } = {}) {
  const meta = await store.readJSON<FilingMeta>("public", `filings/${slug}/meta.json`);
  const blocks = await store.readJSON<Block[]>("public", `filings/${slug}/blocks.json`);
  if (!meta || !blocks) throw new Error("Filing not ingested: " + slug);
  const claimsFile = await store.readJSON<ClaimsFile>("public", `claims/${meta.filingId}.json`);
  if (!claimsFile) throw new Error("No claims for " + slug);
  const prev = await store.readJSON<RulingSet>("public", `rulings/${meta.filingId}.json`);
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

  const rulings: Ruling[] = [];
  const changes: string[] = [];
  for (const c of claimsFile.kept) {
    if (opts.only && !opts.only.includes(c.id)) {
      const kept = prev?.rulings.find((x) => x.claimId === c.id);
      if (kept) rulings.push(kept);
      continue;
    }
    const v = routeClaim(c);
    let r: Ruling;
    try {
      const d = await v.run(c, ctx);
      r = { claimId: c.id, filingId: meta.filingId, slug, rule: v.code, ruleVersion: v.version, checkedAt: new Date().toISOString(), ...d };
    } catch (e) {
      const last = prev?.rulings.find((x) => x.claimId === c.id);
      r = last
        ? { ...last, error: "Not checked at this run: a source failed. Showing the ruling from " + last.checkedAt + "." }
        : { claimId: c.id, filingId: meta.filingId, slug, rule: v.code, ruleVersion: v.version, verdict: "cant_check", headline: "Not checked at this run", said: c.quote, shows: "A source failed during this run; the ruling will be made at the next run.", explanationRequested: false, exhibits: [], checkedAt: new Date().toISOString(), error: (e as Error).message };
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
  const findings = meta.demo ? undefined : await findingsFor(ctx, claimsFile.kept).catch(() => undefined);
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
  if (prev) await store.writeJSON("public", `rulings/history/${meta.filingId}/${prev.ruledAt.replace(/[:.]/g, "-")}.json`, { ruledAt: prev.ruledAt, verdicts: prev.rulings.map((r) => [r.claimId, r.verdict, r.rulingHash]) });
  await store.writeJSON("public", `rulings/${meta.filingId}.json`, set);
  if (mint.info) await store.writeJSON("public", `snapshots/${meta.mint}/${new Date().toISOString().slice(0, 10)}.json`, { at: new Date().toISOString(), slot: mint.info.slot, supply: mint.info.supply, mintAuthority: mint.info.mintAuthority, freezeAuthority: mint.info.freezeAuthority, label: "Sworn's own daily snapshot" });

  const summary = (Object.entries(counts) as [Verdict, number][]).filter(([, k]) => k).map(([v, k]) => `${k} ${VERDICT_WORD[v]}`).join(", ");
  await log({
    actor: "examiner",
    action: `ruled ${opts.only ? opts.only.length + " of " + rulings.length : rulings.length} claims`,
    reason: opts.trigger ?? (prev ? "trigger: manual (CLI)" : "first ruling of a new filing version"),
    subject: slug,
    outputs: summary + (findings?.topHolders?.undeclared.length ? ` · ${findings.topHolders.undeclared.length} large holders not named in the filing` : "") + (changes.length ? ` · changed: ${changes.join("; ")}` : ""),
  });
  return set;
}

export function classCounts(rulings: Ruling[]) {
  const c = { substantiveHolds: 0, identity: 0, existence: 0 };
  for (const r of rulings) {
    if (r.class === "existence") c.existence++;
    else if (r.verdict === "holds" && r.class === "identity") c.identity++;
    else if (r.verdict === "holds") c.substantiveHolds++;
  }
  return c;
}

/**
 * Findings decided by Coingecko that are not claims of the filing:
 *  - top_holders: large holders the filing doesn't name (an explanation is requested only for
 *    plain wallets of 1% or more with no Coingecko label; program-owned accounts are pools or vaults)
 *  - supply_breakdown: the wallets the filing declares vs the non-circulating wallets Coingecko lists.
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
  const sb = await ctx.fx.cgSupply(ctx.meta.coingeckoId);
  const wallets = claims.filter((c) => c.type === "declared_wallet" && c.values.address && c.values.address !== ctx.meta.mint);
  if (sb.ok && wallets.length) {
    const rows: { address: string; role: string; balance: number | null }[] = [];
    for (const w of wallets) {
      const a = await ctx.fx.account(w.values.address!);
      const holder = a.owner === SQUADS_V4_PROGRAM ? squadsVault(w.values.address!, 0) : w.values.address!;
      const tb = await ctx.fx.tokenBalance(holder, ctx.meta.mint);
      rows.push({ address: w.values.address!, role: w.values.role ?? "declared wallet", balance: tb.bal?.total ?? null });
    }
    const d = sb.data ?? {};
    out.supplyBreakdown = {
      at: sb.exhibit.at,
      exhibit: { ...sb.exhibit, label: "Supply breakdown (Coingecko)" },
      cgWallets: Array.isArray(d.non_circulating_wallets) ? d.non_circulating_wallets.length : 0,
      declared: rows,
      cgNonCirculating: d.supply_data?.non_circulating_supply ?? null,
      declaredSum: rows.reduce((s, r) => s + (r.balance ?? 0), 0),
    };
  }
  return out;
}

export async function writeRegister() {
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  const notices = (await store.readJSON<any[]>("public", "notices.json")) ?? [];
  const rows = [];
  const providers = [];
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
      openNotices: notices.filter((x) => x.slug === m.slug && x.status !== "withdrawn").length,
      undeclaredHolders: set?.findings?.topHolders?.undeclared.filter((u: any) => u.ask).length ?? 0,
      priceUsd: set?.priceUsd ?? null,
      supplyNow: set?.supplyNow ?? null,
    });
    const sb = set?.findings?.supplyBreakdown;
    if (sb) providers.push({ slug: m.slug, issuer: m.issuer, ticker: m.ticker, coingeckoId: m.coingeckoId, cgWallets: sb.cgWallets, cgNonCirculating: sb.cgNonCirculating, declared: sb.declared, declaredSum: sb.declaredSum, at: sb.at, filedDate: m.filedDate });
  }
  await store.writeJSON("public", "register.json", { at: new Date().toISOString(), rows });
  await store.writeJSON("public", "declared-wallets.json", { at: new Date().toISOString(), note: "Wallets each filing declares, with balances read from Solana mainnet, next to the non-circulating wallets Coingecko's /coins/{id}/supply_breakdown lists.", rows: providers });
}

export { short };
