// The verifier schedule (SPEC §3.4). Each verifier reads evidence through Fetchers and
// returns a ruling by fixed rules. The model never takes part here.
import type { Claim, Exhibit, FilingMeta, Ruling, Verdict } from "./types";
import { Fetchers, squadsVault, decodeSquadsMultisig } from "./fetchers";
import { fmt, fmtDate, fmtInt, fmtCompact, monthsBetween } from "./numbers";
import { short, SQUADS_V4_PROGRAM, TOKEN_PROGRAM, TOKEN_2022_PROGRAM, explorer } from "./rpc";

export interface VerifyCtx {
  meta: FilingMeta;
  claims: Claim[];
  fx: Fetchers;
  priceUsd: number | null;
  tgeDate?: string | null; // from the filing text, if stated
  now: Date;
}

export type Draft = Omit<Ruling, "claimId" | "filingId" | "slug" | "checkedAt" | "rulingHash" | "rule" | "ruleVersion">;

export interface VerifierDef {
  code: string;
  version: number;
  family: "Token" | "Supply" | "Wallets" | "Arithmetic" | "Vesting" | "Holders" | "Market makers" | "Buybacks" | "Governance";
  title: string;
  rule: string; // the rule in one or two plain sentences
  tolerance: string;
  sources: string[]; // exact calls
  run: (c: Claim, ctx: VerifyCtx) => Promise<Draft>;
}

const T = (ctx: VerifyCtx) => ctx.meta.ticker;
const usd = (tokens: number, ctx: VerifyCtx) => (ctx.priceUsd ? tokens * ctx.priceUsd : undefined);

function cant(reason: string, said: string, exhibits: Exhibit[] = [], note?: string): Draft {
  return { verdict: "cant_check", headline: reason, said, shows: reason, note, explanationRequested: false, exhibits };
}
function draft(verdict: Verdict, d: Omit<Draft, "verdict" | "explanationRequested">): Draft {
  return { verdict, explanationRequested: verdict === "differs" || verdict === "breached" || verdict === "doesnt_add_up", ...d };
}
const okEx = (...e: (Exhibit | undefined | null)[]) => e.filter(Boolean) as Exhibit[];

// ---------------------------------------------------------------- Token family
async function mintFacts(ctx: VerifyCtx) {
  const m = await ctx.fx.mint(ctx.meta.mint);
  const info = await ctx.fx.cgTokenInfo(ctx.meta.mint);
  return { m, info, attr: info.data?.data?.attributes ?? null };
}

const T001: VerifierDef = {
  code: "T-001",
  version: 1,
  family: "Token",
  title: "Mint identity",
  rule: "The stated address is a token mint owned by the SPL Token or Token-2022 program, and Coingecko maps it to this filing's coin.",
  tolerance: "exact",
  sources: ["RPC getAccountInfo(mint, {encoding: jsonParsed})", "GET /onchain/networks/solana/tokens/{mint}/info"],
  async run(c, ctx) {
    const addr = c.values.address!;
    const said = `The token's mint on Solana is ${short(addr, 6)}.`;
    if (addr !== ctx.meta.mint) {
      const a = await ctx.fx.account(addr);
      return cant("Not this token's Solana mint", said, okEx(a.exhibit), `Coingecko lists ${short(ctx.meta.mint, 6)} as the Solana mint; this address is owned by ${a.owner ? short(a.owner, 6) : "no program (no account)"}.`);
    }
    const { m, info, attr } = await mintFacts(ctx);
    if (!m.info) return cant("Mint not readable now", said, okEx(m.exhibit), m.error);
    const progOk = m.info.owner === TOKEN_PROGRAM || m.info.owner === TOKEN_2022_PROGRAM;
    const cgId = attr?.coingecko_coin_id ?? null;
    const prog = m.info.owner === TOKEN_2022_PROGRAM ? "Token-2022" : "SPL Token";
    if (progOk && (cgId === ctx.meta.coingeckoId || cgId === null))
      return draft("holds", {
        headline: `${prog} mint, ${fmt(m.info.supply)} ${T(ctx)} on chain`,
        said,
        shows: `A ${prog} mint with ${m.info.decimals} decimals${cgId ? `; Coingecko maps it to ${cgId}` : ""}, slot ${fmtInt(m.info.slot)}.`,
        tolerance: "exact",
        exhibits: okEx(m.exhibit, info.ok ? info.exhibit : null),
        slot: m.info.slot,
      });
    return draft("differs", {
      headline: progOk ? `Coingecko maps it to ${cgId}` : "Not a token mint",
      said,
      shows: progOk ? `Coingecko maps this mint to ${cgId}, not ${ctx.meta.coingeckoId}.` : `The account is owned by ${short(m.info.owner, 6)}, not a token program.`,
      exhibits: okEx(m.exhibit, info.exhibit),
      slot: m.info.slot,
    });
  },
};

function authorityVerifier(code: string, which: "mint" | "freeze"): VerifierDef {
  const field = which === "mint" ? "mintAuthority" : "freezeAuthority";
  const cgField = which === "mint" ? "mint_authority" : "freeze_authority";
  return {
    code,
    version: 1,
    family: "Token",
    title: which === "mint" ? "Mint authority" : "Freeze authority",
    rule: `The ${which} authority on the mint account matches the filing (none, or the named holder). Coingecko's token info must agree; if the two sources disagree the ruling says so and follows the chain.`,
    tolerance: "exact",
    sources: ["RPC getAccountInfo(mint, {encoding: jsonParsed})", "GET /onchain/networks/solana/tokens/{mint}/info"],
    async run(c, ctx) {
      const { m, info, attr } = await mintFacts(ctx);
      const stated = (c.values.stated ?? "").toLowerCase();
      const statedNone = /none|null|revoked|disabled|renounced|no /.test(stated) || stated === "none";
      const said = statedNone ? `There is no ${which} authority.` : c.values.address ? `The ${which} authority is ${short(c.values.address, 6)}.` : `A ${which} authority exists (${c.values.stated ?? "held"}).`;
      if (!m.info) return cant("Mint not readable now", said, okEx(m.exhibit), m.error);
      const chain = (m.info as any)[field] as string | null;
      const cgSays = attr?.[cgField] as string | undefined; // "yes" | "no"
      const agree = cgSays === undefined || (cgSays === "no") === (chain === null);
      const srcNote = cgSays === undefined ? "Coingecko token info unavailable; chain only." : agree ? `Coingecko token info agrees (${cgField}: "${cgSays}").` : `Sources disagree: Coingecko says ${cgField} "${cgSays}". The chain is followed.`;
      const shows = chain === null ? `No ${which} authority on the mint at slot ${fmtInt(m.info.slot)}. ${srcNote}` : `${which === "mint" ? "Mint" : "Freeze"} authority is ${short(chain, 6)} at slot ${fmtInt(m.info.slot)}. ${srcNote}`;
      const ex = okEx(m.exhibit, info.ok ? info.exhibit : null);
      let verdict: Verdict;
      if (statedNone) verdict = chain === null ? "holds" : "differs";
      else if (c.values.address) verdict = chain === c.values.address ? "holds" : "differs";
      else if (stated === "unknown") return cant(`Filing does not say who holds it`, said, ex, shows);
      else verdict = chain !== null ? "holds" : "differs";
      return draft(verdict, {
        headline: chain === null ? `No ${which} authority` : `${which === "mint" ? "Mint" : "Freeze"} authority ${short(chain)}`,
        said,
        shows,
        tolerance: "exact",
        note: agree ? undefined : "Coingecko and the chain disagree.",
        exhibits: ex,
        slot: m.info.slot,
      });
    },
  };
}
const T002 = authorityVerifier("T-002", "mint");
const T003 = authorityVerifier("T-003", "freeze");

// ---------------------------------------------------------------- Supply family
const CEILING = /launch|launched|initial|genesis|\bTGE\b|issued|hard cap|capped|cap of|max(imum)?\b|fixed|total supply of|minted at/i;
const AT_LAUNCH = /launch|\bTGE\b|genesis|initial|issued/i;

const S101: VerifierDef = {
  code: "S-101",
  version: 1,
  family: "Supply",
  title: "Total or maximum supply",
  rule: "The chain's mint supply is the truth. A launch, cap or fixed-supply statement holds when supply never exceeded it (no mint authority, so supply can only fall) or equals it. A present-tense supply statement holds within tolerance; a dated one is compared only if the gap can be explained.",
  tolerance: "0.001% (exact statements), 5% when the filing says about or ~",
  sources: ["RPC getAccountInfo(mint, {encoding: jsonParsed})", "GET /coins/{id}"],
  async run(c, ctx) {
    const amount = c.values.amount;
    const said = `Supply ${c.values.asOf ? "as of " + fmtDate(c.values.asOf) : ""} is ${fmt(amount)} ${T(ctx)}.`.replace("Supply  is", "Supply is");
    if (!amount) return cant("No amount stated", said);
    const m = await ctx.fx.mint(ctx.meta.mint);
    const coin = await ctx.fx.cgCoin(ctx.meta.coingeckoId);
    if (!m.info) return cant("Mint not readable now", said, okEx(m.exhibit), m.error);
    const chain = m.info.supply;
    const md = coin.data?.market_data;
    const cgTotal = md?.total_supply as number | undefined;
    const cgMax = md?.max_supply as number | undefined;
    const gap = chain - amount;
    const tol = c.values.approximate ? 0.05 : 0.00001;
    const rel = Math.abs(gap) / amount;
    const lagNote = cgTotal && Math.abs(cgTotal - chain) / chain > 0.001 ? ` Coingecko's total_supply (${fmt(cgTotal)}) differs from the chain by ${fmt(cgTotal - chain)}.` : "";
    const ex = okEx(m.exhibit, coin.ok ? coin.exhibit : null);
    const base = { exhibits: ex, slot: m.info.slot, tolerance: c.values.approximate ? "5%" : "0.001%" };
    if (rel <= tol)
      return draft("holds", { ...base, headline: `${fmt(chain)} ${T(ctx)} on chain`, said, shows: `Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}.${lagNote}` });
    const ceiling = CEILING.test(c.quote) && (!c.values.asOf || AT_LAUNCH.test(c.quote));
    const noMint = m.info.mintAuthority === null;
    if (ceiling && gap < 0)
      return draft("holds", {
        ...base,
        headline: `${fmt(chain)} on chain, ${fmtCompact(-gap)} burned`,
        said,
        shows: `Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}: ${fmt(-gap)} below the stated amount${noMint ? ", and minting is disabled, so supply has only fallen (burns)" : " (burns); a mint authority exists, so the supply is not fixed going forward"}.${lagNote}`,
        note: "A launch or cap figure is a ceiling; burns since launch don't contradict it.",
        delta: { tokens: gap, usd: usd(gap, ctx), percent: (gap / amount) * 100 },
      });
    if (ceiling && gap > 0)
      return draft("differs", {
        ...base,
        headline: `${fmt(chain)} on chain, ${fmtCompact(gap)} above`,
        said,
        shows: `Chain supply is ${fmt(chain)} ${T(ctx)}, ${fmt(gap)} more than the stated cap or launch supply.${lagNote}`,
        delta: { tokens: gap, usd: usd(gap, ctx), percent: (gap / amount) * 100 },
      });
    // present-tense or dated statement that no longer matches
    const asOf = c.values.asOf ?? ctx.meta.filedDate;
    const days = Math.max(1, Math.round((ctx.now.getTime() - new Date(asOf + "T00:00:00Z").getTime()) / 86400000));
    const perDay = gap / days;
    const burnClaim = ctx.claims.some((x) => x.type === "burn" || (x.type === "buyback" && /burn/i.test(x.quote)));
    const mintPossible = m.info.mintAuthority !== null;
    const explained = (gap < 0 && burnClaim) || (gap > 0 && mintPossible && (c.values.asOf || /emission|inflation|per day|daily/i.test(ctx.claims.map((x) => x.quote).join(" "))));
    if (c.values.asOf && explained)
      return {
        verdict: "changed",
        explanationRequested: false,
        ...base,
        headline: `${fmt(chain)} now, ${gap > 0 ? "+" : ""}${fmtCompact(gap)} since ${fmtDate(asOf)}`,
        said,
        shows: `Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}, ${gap > 0 ? "up" : "down"} ${fmt(Math.abs(gap))} since the stated date (${fmtCompact(Math.abs(perDay))} a day over ${days} days). The direction matches the filing's own ${gap < 0 ? "burn" : "issuance"} terms.`,
        note: "Neither Coingecko nor RPC gives total supply at a past date, so the stated figure at that date is not re-checked; the change since is.",
        delta: { tokens: gap, usd: usd(gap, ctx), percent: (gap / amount) * 100 },
      };
    return draft(c.values.asOf ? "cant_check" : "differs", {
      ...base,
      headline: `${fmt(chain)} on chain (${gap > 0 ? "+" : ""}${fmtCompact(gap)})`,
      said,
      shows: `Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}, ${fmt(Math.abs(gap))} ${gap > 0 ? "more" : "less"} than stated (${((gap / amount) * 100).toFixed(2)}%).${lagNote}`,
      note: c.values.asOf ? "Supply at the stated date is not available from Coingecko or RPC." : "No burn or issuance term in the filing explains the gap.",
      delta: { tokens: gap, usd: usd(gap, ctx), percent: (gap / amount) * 100 },
    });
  },
};

const S102: VerifierDef = {
  code: "S-102",
  version: 1,
  family: "Supply",
  title: "Circulating supply",
  rule: "Coingecko's circulating supply now (or implied by market cap ÷ price on the stated date) is compared with the stated figure.",
  tolerance: "5%",
  sources: ["GET /coins/{id}", "GET /coins/{id}/history?date=dd-mm-yyyy"],
  async run(c, ctx) {
    const amount = c.values.amount;
    const said = `Circulating supply${c.values.asOf ? " as of " + fmtDate(c.values.asOf) : ""} is ${fmt(amount)} ${T(ctx)}.`;
    if (!amount) return cant("No amount stated", said);
    const asOf = c.values.asOf;
    if (asOf && monthsBetween(asOf, ctx.now.toISOString()) > 1) {
      const h = await ctx.fx.cgHistory(ctx.meta.coingeckoId, asOf.length === 7 ? asOf + "-01" : asOf);
      const md = h.data?.market_data;
      const mc = md?.market_cap?.usd;
      const px = md?.current_price?.usd;
      if (!mc || !px) return cant("No Coingecko history for that date", said, okEx(h.exhibit));
      const implied = mc / px;
      const rel = (implied - amount) / amount;
      return draft(Math.abs(rel) <= 0.05 ? "holds" : "cant_check", {
        headline: Math.abs(rel) <= 0.05 ? `${fmtCompact(implied)} implied on ${fmtDate(asOf)}` : `Proxy for ${fmtDate(asOf)} too rough to rule`,
        said,
        shows: `Coingecko's market cap ÷ price on ${fmtDate(asOf)} implies ${fmt(implied)} ${T(ctx)} circulating (${(rel * 100).toFixed(1)}% vs stated).`,
        tolerance: "5%",
        note: Math.abs(rel) <= 0.05 ? "Implied circulating = market cap ÷ price from /coins/{id}/history." : "Implied circulating = market cap ÷ price from /coins/{id}/history. Historical market caps can use a different circulating figure than the one quoted, so a gap on this proxy is not ruled a difference.",
        exhibits: okEx(h.exhibit),
        delta: { tokens: implied - amount, usd: usd(implied - amount, ctx), percent: rel * 100 },
      });
    }
    const coin = await ctx.fx.cgCoin(ctx.meta.coingeckoId);
    const circ = coin.data?.market_data?.circulating_supply as number | undefined;
    if (!circ) return cant("Coingecko circulating supply unavailable", said, okEx(coin.exhibit), coin.error);
    const rel = (circ - amount) / amount;
    return draft(Math.abs(rel) <= 0.05 ? "holds" : "differs", {
      headline: `${fmtCompact(circ)} circulating now`,
      said,
      shows: `Coingecko lists ${fmt(circ)} ${T(ctx)} circulating (${(rel * 100).toFixed(1)}% vs stated).`,
      tolerance: "5%",
      exhibits: okEx(coin.exhibit),
      delta: { tokens: circ - amount, usd: usd(circ - amount, ctx), percent: rel * 100 },
    });
  },
};

const S103: VerifierDef = {
  code: "S-103",
  version: 1,
  family: "Supply",
  title: "Burn statement",
  rule: "Burned so far = the filing's stated total supply − chain supply. The statement holds when at least the stated amount is gone (within 1%); more burned later is noted.",
  tolerance: "1%",
  sources: ["RPC getAccountInfo(mint, {encoding: jsonParsed})"],
  async run(c, ctx) {
    const totalClaim = ctx.claims.find((x) => x.type === "total_supply" && x.values.amount && CEILING.test(x.quote)) ?? ctx.claims.find((x) => x.type === "total_supply" && x.values.amount);
    const total = c.values.total ?? totalClaim?.values.amount ?? null;
    const burned = c.values.amount ?? (c.values.percent && total ? (c.values.percent / 100) * total : null);
    const said = `${c.values.amount ? fmt(c.values.amount) + " " + T(ctx) : c.values.percent + "% of supply"} ${c.commitment === "forward" ? "will be" : "was"} burned${c.values.date ? " (" + fmtDate(c.values.date) + ")" : ""}.`;
    if (!burned || !total) return cant("No base supply to measure the burn against", said);
    if (c.commitment === "forward") return cant("A future burn; watched, not ruled yet", said);
    const m = await ctx.fx.mint(ctx.meta.mint);
    if (!m.info) return cant("Mint not readable now", said, okEx(m.exhibit), m.error);
    const gone = total - m.info.supply;
    const ex = okEx(m.exhibit, totalClaim ? filingExhibit(totalClaim, ctx) : null);
    const ok = gone >= burned * 0.99;
    return draft(ok ? "holds" : "differs", {
      headline: `${fmtCompact(gone)} gone of ${fmtCompact(total)}`,
      said,
      shows: `Chain supply is ${fmt(m.info.supply)} ${T(ctx)}, so ${fmt(gone)} of the stated ${fmt(total)} is gone${ok && gone > burned * 1.01 ? ` (${fmt(gone - burned)} more than this statement, later burns)` : ""}.`,
      tolerance: "1%",
      exhibits: ex,
      slot: m.info.slot,
    });
  },
};

const S104: VerifierDef = {
  code: "S-104",
  version: 1,
  family: "Supply",
  title: "Supply at launch",
  rule: "Initial circulating supply is compared with Coingecko's market cap ÷ price on the launch date. Initial float has no Coingecko equivalent.",
  tolerance: "5%",
  sources: ["GET /coins/{id}/history?date=dd-mm-yyyy"],
  async run(c, ctx) {
    const amount = c.values.amount;
    const role = (c.values.role ?? "").toLowerCase();
    const said = `${role.includes("float") ? "Initial float" : "Initial circulating supply"} was ${fmt(amount)} ${T(ctx)}.`;
    if (!amount) return cant("No amount stated", said);
    if (role.includes("float") || /float/i.test(c.quote)) return cant("Float has no on-chain or Coingecko measure", said, [], "The filing does not show how the float was derived from its allocation table.");
    const date = c.values.date ?? ctx.tgeDate;
    if (!date) return cant("Launch date not stated", said);
    const h = await ctx.fx.cgHistory(ctx.meta.coingeckoId, date);
    const md = h.data?.market_data;
    const mc = md?.market_cap?.usd;
    const px = md?.current_price?.usd;
    if (!mc || !px) return cant(`No Coingecko market cap on ${fmtDate(date)}`, said, okEx(h.exhibit), "Coingecko's record for launch day has no market cap, so circulating supply then can't be implied.");
    const implied = mc / px;
    const rel = (implied - amount) / amount;
    return draft(Math.abs(rel) <= 0.05 ? "holds" : "cant_check", {
      headline: `${fmtCompact(implied)} implied on ${fmtDate(date)}`,
      said,
      shows: `Coingecko's market cap ÷ price on ${fmtDate(date)} implies ${fmt(implied)} ${T(ctx)} circulating (${(rel * 100).toFixed(1)}% vs stated).`,
      note: Math.abs(rel) > 0.05 ? "Launch-day market caps are often incomplete on aggregators, so a gap here is not ruled as a difference." : undefined,
      tolerance: "5%",
      exhibits: okEx(h.exhibit, date === ctx.tgeDate ? { source: "filing", label: "Launch date stated in the filing", at: ctx.now.toISOString(), excerpt: date } : null),
    });
  },
};

const S105: VerifierDef = {
  code: "S-105",
  version: 1,
  family: "Supply",
  title: "Unlock schedule vs circulating",
  rule: "Expected circulating today = unlocked at launch + vested share of the rest, computed two ways (vesting starts after the cliff; vesting counts from launch). Coingecko's circulating must sit inside that band ± 2%.",
  tolerance: "schedule band ± 2%",
  sources: ["GET /coins/{id}"],
  async run(c, ctx) {
    const v = c.values;
    const said = `Schedule: ${v.tgeAmount ? fmt(v.tgeAmount) + " at launch, " : ""}${v.cliffMonths ? v.cliffMonths + "-month cliff, " : ""}${v.vestMonths ? v.vestMonths + "-month vest" : "vesting"}.`;
    const total = v.total ?? ctx.claims.find((x) => x.type === "total_supply")?.values.amount;
    const start = v.startDate ?? ctx.tgeDate;
    if (!v.tgeAmount || !v.vestMonths || !total || !start) return cant("Schedule not complete enough to compute", said, [], "Needs launch amount, vesting length, total and start date in the filing.");
    const coin = await ctx.fx.cgCoin(ctx.meta.coingeckoId);
    const circ = coin.data?.market_data?.circulating_supply as number | undefined;
    if (!circ) return cant("Coingecko circulating supply unavailable", said, okEx(coin.exhibit));
    const months = monthsBetween(start, ctx.now.toISOString());
    const rest = total - v.tgeAmount;
    const cliff = v.cliffMonths ?? 0;
    const a = v.tgeAmount + rest * Math.min(1, Math.max(0, months - cliff) / v.vestMonths);
    const b = v.tgeAmount + (months >= cliff ? rest * Math.min(1, months / v.vestMonths) : 0);
    const lo = Math.min(a, b) * 0.98;
    const hi = Math.max(a, b) * 1.02;
    const inside = circ >= lo && circ <= hi;
    return draft(inside ? "holds" : "differs", {
      headline: `${fmtCompact(circ)} circulating; band ${fmtCompact(Math.min(a, b))}–${fmtCompact(Math.max(a, b))}`,
      said,
      shows: `${months.toFixed(2)} months since ${fmtDate(start)}: the schedule gives ${fmt(Math.min(a, b))}–${fmt(Math.max(a, b))} ${T(ctx)}; Coingecko lists ${fmt(circ)} circulating.`,
      tolerance: "band ± 2%",
      exhibits: okEx(coin.exhibit),
    });
  },
};

// ---------------------------------------------------------------- Wallets family
interface Holding {
  address: string;
  holder: string; // the account actually holding tokens (vault PDA for Squads)
  ownerProgram: string | null;
  exists: boolean;
  balance: number | null;
  cgBalance: number | null;
  exhibits: Exhibit[];
  slot?: number;
  note?: string;
}

async function holdingOf(addr: string, ctx: VerifyCtx): Promise<Holding> {
  const a = await ctx.fx.account(addr);
  const ex: Exhibit[] = [a.exhibit];
  let holder = addr;
  let note: string | undefined;
  if (a.owner === TOKEN_PROGRAM || a.owner === TOKEN_2022_PROGRAM) {
    const ta = await ctx.fx.tokenAccount(addr);
    ex.push(ta.exhibit);
    if (ta.info?.mint === ctx.meta.mint) return { address: addr, holder: addr, ownerProgram: a.owner, exists: true, balance: ta.info.amount, cgBalance: null, exhibits: ex, slot: ta.exhibit.slot, note: "The address is itself a token account." };
    return { address: addr, holder: addr, ownerProgram: a.owner, exists: true, balance: 0, cgBalance: null, exhibits: ex, note: "The address is a token account for a different mint." };
  }
  if (a.owner === SQUADS_V4_PROGRAM) {
    holder = squadsVault(addr, 0);
    note = `The address is a Squads v4 multisig; its vault 0 is ${short(holder, 6)}.`;
  }
  const tb = await ctx.fx.tokenBalance(holder, ctx.meta.mint);
  ex.push(tb.exhibit);
  const cgb = await ctx.fx.cgBalances(holder);
  let cgBalance: number | null = null;
  if (cgb.ok) {
    const row = (cgb.data?.data?.attributes?.balances ?? []).find((b: any) => b.address === ctx.meta.mint);
    cgBalance = row ? Number(row.balance) : 0;
    ex.push(cgb.exhibit);
  }
  return { address: addr, holder, ownerProgram: a.owner, exists: a.exists, balance: tb.bal ? tb.bal.total : null, cgBalance, exhibits: ex, slot: tb.bal?.slot, note };
}

function agreeNote(h: Holding, ctx: VerifyCtx): string {
  if (h.cgBalance === null || h.balance === null) return "";
  const d = Math.abs(h.cgBalance - h.balance);
  return d <= Math.max(1e-6, h.balance * 1e-6) ? " Coingecko's wallet balance agrees." : ` Coingecko's wallet balance shows ${fmt(h.cgBalance)} (indexing lag possible).`;
}

/**
 * Last movement of this token for an empty wallet. RPC finds it (newest signature on the
 * wallet's token accounts → the transaction's token-balance change); Coingecko's transfers
 * for that day confirm it as a second source.
 */
async function lastMovement(holder: string, ctx: VerifyCtx) {
  const tb = await ctx.fx.tokenBalance(holder, ctx.meta.mint);
  const exhibits: Exhibit[] = [];
  let best: { sig: string; time: number } | null = null;
  for (const acc of tb.bal?.accounts ?? []) {
    const s = await ctx.fx.signatures(acc.pubkey, 5);
    exhibits.push(s.exhibit);
    const top = s.sigs.find((x) => x.blockTime);
    if (top && (!best || (top.blockTime ?? 0) > best.time)) best = { sig: top.signature, time: top.blockTime! };
  }
  if (!best) return { last: null as any, exhibits };
  const t = await ctx.fx.tx(best.sig);
  exhibits.push(t.exhibit);
  const meta = t.tx?.meta;
  const pre = (meta?.preTokenBalances ?? []).filter((b: any) => b.mint === ctx.meta.mint);
  const post = (meta?.postTokenBalances ?? []).filter((b: any) => b.mint === ctx.meta.mint);
  const amt = (list: any[], owner: string) => list.filter((b) => b.owner === owner).reduce((s, b) => s + Number(b.uiTokenAmount.uiAmountString ?? 0), 0);
  const change = amt(post, holder) - amt(pre, holder);
  const owners = new Set<string>([...pre, ...post].map((b: any) => b.owner));
  owners.delete(holder);
  let counterparty: string | null = null;
  let bestGain = 0;
  for (const o of owners) {
    const g = amt(post, o) - amt(pre, o);
    if (Math.sign(g) === -Math.sign(change) && Math.abs(g) > bestGain) {
      bestGain = Math.abs(g);
      counterparty = o;
    }
  }
  const at = new Date(best.time * 1000).toISOString();
  // second source: Coingecko transfers on that day
  const day = at.slice(0, 10);
  const next = [new Date(best.time * 1000 + 86400000).toISOString().slice(0, 10), ctx.now.toISOString().slice(0, 10)].sort()[0];
  const cgT = await ctx.fx.cgTransfers(holder, { token: ctx.meta.mint, from: day, to: next });
  const cgRow = (cgT.data?.data ?? []).map((x: any) => x.attributes).find((x: any) => x.tx_hash === best!.sig);
  if (cgT.ok) exhibits.push({ ...cgT.exhibit, label: cgRow ? "Coingecko lists the same transfer" : "Coingecko transfers for that day" });
  return {
    last: { tx_hash: best.sig, block_timestamp: at, amount: Math.abs(change), direction: change < 0 ? "out" : "in", to_address: change < 0 ? counterparty : holder, from_address: change < 0 ? holder : counterparty, cgAgrees: !!cgRow },
    exhibits,
  };
}

const W201: VerifierDef = {
  code: "W-201",
  version: 1,
  family: "Wallets",
  title: "Declared wallet holds the token",
  rule: "A wallet the filing labels as holding this token must exist and hold a balance above zero (or the stated amount ± 5%). The balance is read from the chain and cross-checked with Coingecko. An empty wallet is dated by its last outgoing transfer.",
  tolerance: "balance > 0, or stated amount ± 5%",
  sources: ["RPC getAccountInfo(address)", "RPC getTokenAccountsByOwner(address, {mint})", "GET /onchain/wallets/{address}/balances?networks=solana", "GET /onchain/networks/solana/wallets/{address}/transfers?token={mint}"],
  async run(c, ctx) {
    const addr = c.values.address!;
    const role = c.values.role ?? c.subject ?? "Declared wallet";
    const said = `${role} ${short(addr, 4)}${c.values.controller ? " (" + c.values.controller + ")" : ""} holds ${T(ctx)} for this role.`;
    const h = await holdingOf(addr, ctx);
    if (!h.exists && h.ownerProgram === null && (h.balance ?? 0) === 0)
      return draft("differs", { headline: "No account at this address", said, shows: `There is no account at ${short(addr, 6)} on Solana mainnet.`, exhibits: h.exhibits });
    if (h.balance === null) return cant("Balance not readable now", said, h.exhibits);
    const pct = await supplyPct(h.balance, ctx);
    const base = { exhibits: h.exhibits, slot: h.slot, note: h.note };
    if (h.balance > 0) {
      if (c.values.amount) {
        const rel = (h.balance - c.values.amount) / c.values.amount;
        if (Math.abs(rel) > 0.05)
          return draft(monthsBetween(ctx.meta.filedDate, ctx.now.toISOString()) > 1 ? "changed" : "differs", {
            ...base,
            headline: `${fmt(h.balance)} ${T(ctx)} (${rel > 0 ? "+" : ""}${(rel * 100).toFixed(1)}%)`,
            said: `${role} holds ${fmt(c.values.amount)} ${T(ctx)}.`,
            shows: `The wallet holds ${fmt(h.balance)} ${T(ctx)} at slot ${fmtInt(h.slot)}.${agreeNote(h, ctx)}`,
            delta: { tokens: h.balance - c.values.amount, usd: usd(h.balance - c.values.amount, ctx), percent: rel * 100 },
            tolerance: "5%",
          });
      }
      return draft("holds", {
        ...base,
        headline: `${fmt(h.balance)} ${T(ctx)}${pct ? ` (${pct.toFixed(2)}% of supply)` : ""}`,
        said,
        shows: `The wallet holds ${fmt(h.balance)} ${T(ctx)} at slot ${fmtInt(h.slot)}${ctx.priceUsd ? `, about ${fmtUsdShort(h.balance * ctx.priceUsd)}` : ""}.${agreeNote(h, ctx)}`,
        tolerance: "balance > 0",
      });
    }
    // empty: when did it empty?
    const lm = await lastMovement(h.holder, ctx);
    const ex = [...h.exhibits, ...lm.exhibits];
    if (lm.last) {
      const L = lm.last;
      const at = L.block_timestamp as string;
      const beforeFiling = at.slice(0, 10) <= ctx.meta.filedDate;
      for (const e of ex) if (e.method === "getTransaction") e.explorer = explorer.tx(L.tx_hash);
      return draft(beforeFiling ? "differs" : "changed", {
        exhibits: ex,
        slot: h.slot,
        note: [h.note, L.cgAgrees ? "Coingecko's transfer record for that day lists the same transaction and amount." : undefined].filter(Boolean).join(" ") || undefined,
        headline: `0 ${T(ctx)} since ${fmtDate(at)}`,
        said,
        shows: `The wallet holds 0 ${T(ctx)} at slot ${fmtInt(h.slot)}. Its last ${T(ctx)} movement was ${fmt(L.amount)} ${L.direction === "out" ? "out" + (L.to_address ? " to " + short(L.to_address, 4) : "") : "in"} on ${fmtDate(at)} (tx ${short(L.tx_hash, 6)}), ${beforeFiling ? "before" : "after"} the filing date of ${fmtDate(ctx.meta.filedDate)}.`,
      });
    }
    return draft("differs", { ...base, exhibits: ex, headline: `0 ${T(ctx)}`, said, shows: `The wallet holds 0 ${T(ctx)} at slot ${fmtInt(h.slot)} and has no ${T(ctx)} token account history.` });
  },
};

function fmtUsdShort(n: number) {
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
  return "$" + n.toFixed(2);
}

async function supplyPct(balance: number, ctx: VerifyCtx): Promise<number | null> {
  const m = await ctx.fx.mint(ctx.meta.mint);
  return m.info ? (balance / m.info.supply) * 100 : null;
}

const W203: VerifierDef = {
  code: "W-203",
  version: 1,
  family: "Wallets",
  title: "Wallet equals non-circulating supply",
  rule: "When the filing says a wallet is the non-circulating supply, its balance must equal Coingecko's total − circulating supply.",
  tolerance: "2%",
  sources: ["RPC getTokenAccountsByOwner(address, {mint})", "GET /onchain/wallets/{address}/balances?networks=solana", "GET /coins/{id}"],
  async run(c, ctx) {
    const addr = c.values.address!;
    const said = `The non-circulating supply is the wallet ${short(addr, 4)}.`;
    const h = await holdingOf(addr, ctx);
    const coin = await ctx.fx.cgCoin(ctx.meta.coingeckoId);
    const md = coin.data?.market_data;
    if (h.balance === null || !md?.total_supply || !md?.circulating_supply) return cant("Balance or Coingecko supply unavailable", said, okEx(...h.exhibits, coin.exhibit));
    const nonCirc = md.total_supply - md.circulating_supply;
    const rel = (h.balance - nonCirc) / nonCirc;
    return draft(Math.abs(rel) <= 0.02 ? "holds" : "differs", {
      headline: `${fmtCompact(h.balance)} vs ${fmtCompact(nonCirc)} non-circulating`,
      said,
      shows: `The wallet holds ${fmt(h.balance)} ${T(ctx)}; Coingecko's total − circulating is ${fmt(md.total_supply)} − ${fmt(md.circulating_supply)} = ${fmt(nonCirc)} (gap ${fmt(nonCirc - h.balance)}, ${(Math.abs(rel) * 100).toFixed(2)}%).`,
      tolerance: "2%",
      exhibits: okEx(...h.exhibits, coin.exhibit),
      slot: h.slot,
      delta: { tokens: h.balance - nonCirc, usd: usd(h.balance - nonCirc, ctx), percent: rel * 100 },
    });
  },
};

const W204: VerifierDef = {
  code: "W-204",
  version: 1,
  family: "Wallets",
  title: "Wallet sum",
  rule: "The balances of the wallets the statement names (or the filing's declared wallets whose label contains the same holder) are summed and compared with the stated amount.",
  tolerance: "5% for about/~, else 2%",
  sources: ["RPC getTokenAccountsByOwner(address, {mint}) × n", "GET /onchain/wallets/{address}/balances?networks=solana × n"],
  async run(c, ctx) {
    let addrs = [c.values.address, ...(c.values.addresses ?? [])].filter(Boolean) as string[];
    const role = c.values.role ?? c.subject ?? "";
    let mapped = false;
    if (!addrs.length && role) {
      const key = role.split(/\s+/).find((w) => w.length > 3 && /^[A-Z]/.test(w)) ?? role;
      addrs = ctx.claims.filter((x) => (x.type === "declared_wallet" || x.type === "declared_address") && x.values.address && (x.values.role ?? "").toLowerCase().includes(key.toLowerCase())).map((x) => x.values.address!);
      mapped = addrs.length > 0;
    }
    const said = `${role || "The named wallets"} hold${c.values.approximate ? " about" : ""} ${c.values.amount ? fmt(c.values.amount) + " " + T(ctx) : (c.values.percent ?? "?") + "% of supply"}.`;
    if (!addrs.length) return cant("No wallet addresses for this holder", said);
    const m = await ctx.fx.mint(ctx.meta.mint);
    const target = c.values.amount ?? (c.values.percent && m.info ? (c.values.percent / 100) * m.info.supply : null);
    if (!target) return cant("No amount to compare", said);
    let sum = 0;
    const ex: Exhibit[] = [];
    for (const a of addrs) {
      const h = await holdingOf(a, ctx);
      sum += h.balance ?? 0;
      ex.push(...h.exhibits);
    }
    const rel = (sum - target) / target;
    const tol = c.values.approximate ? 0.05 : 0.02;
    const old = monthsBetween(c.values.asOf ?? ctx.meta.filedDate, ctx.now.toISOString()) > 1;
    const v: Verdict = Math.abs(rel) <= tol ? "holds" : old && !c.values.approximate ? "changed" : "differs";
    return draft(v, {
      headline: `${addrs.length} wallets hold ${fmtCompact(sum)} (${rel > 0 ? "+" : ""}${(rel * 100).toFixed(1)}%)`,
      said,
      shows: `${addrs.length} wallet${addrs.length > 1 ? "s" : ""}${mapped ? ` labelled "${role}" in the filing` : ""} hold ${fmt(sum)} ${T(ctx)} at slot ${fmtInt(m.info?.slot)}, ${(rel * 100).toFixed(1)}% ${rel >= 0 ? "above" : "below"} the stated ${fmt(target)}.`,
      tolerance: c.values.approximate ? "5%" : "2%",
      exhibits: ex,
      slot: m.info?.slot,
      delta: { tokens: sum - target, usd: usd(sum - target, ctx), percent: rel * 100 },
    });
  },
};

const W202: VerifierDef = {
  code: "W-202",
  version: 1,
  family: "Wallets",
  title: "Locked wallet hasn't moved",
  rule: "Any outgoing transfer of this token from the wallet after the filing date and before the lock ends is a breach.",
  tolerance: "zero outflows",
  sources: ["GET /onchain/networks/solana/wallets/{address}/transfers?token={mint}&direction=out&from=&to=", "RPC accountSubscribe (watcher)"],
  async run(c, ctx) {
    const addr = c.values.address!;
    const until = c.values.until;
    const said = `${short(addr, 4)} is locked${until ? " until " + fmtDate(until) : ""}; no transfers out.`;
    const from = ctx.meta.filedDate;
    const to = until && until < ctx.now.toISOString().slice(0, 10) ? until : ctx.now.toISOString().slice(0, 10);
    const t = await ctx.fx.cgTransfers(addr, { token: ctx.meta.mint, direction: "out", from, to });
    if (!t.ok) return cant("Transfers not readable now", said, okEx(t.exhibit), t.error);
    const rows = (t.data?.data ?? []).map((x: any) => x.attributes).filter((x: any) => x.direction === "out");
    if (rows.length === 0)
      return draft("holds", { headline: `No outflows since ${fmtDate(from)}`, said, shows: `Coingecko lists no outgoing ${T(ctx)} transfers from the wallet between ${fmtDate(from)} and ${fmtDate(to)}.`, exhibits: okEx(t.exhibit), tolerance: "zero outflows" });
    const total = rows.reduce((s: number, x: any) => s + Number(x.amount), 0);
    const first = rows.sort((a: any, b: any) => (a.block_timestamp > b.block_timestamp ? 1 : -1))[0];
    return draft("breached", {
      headline: `${fmt(total)} ${T(ctx)} moved out`,
      said,
      shows: `${rows.length} outgoing transfer${rows.length > 1 ? "s" : ""} totalling ${fmt(total)} ${T(ctx)} since ${fmtDate(from)}; first on ${fmtDate(first.block_timestamp)} (tx ${short(first.tx_hash, 6)}).`,
      exhibits: okEx(t.exhibit, { source: "coingecko", label: "First outgoing transfer", at: first.block_timestamp, excerpt: first.tx_hash, explorer: explorer.tx(first.tx_hash) }),
      delta: { tokens: -total, usd: usd(-total, ctx) },
    });
  },
};

const W205: VerifierDef = {
  code: "W-205",
  version: 1,
  family: "Wallets",
  title: "Declared address exists",
  rule: "An address the filing names (program, authority, multisig, distributor) must have an account on Solana mainnet. The owner program is recorded; any balance of this token is noted, not ruled.",
  tolerance: "exact",
  sources: ["RPC getAccountInfo(address)", "RPC getTokenAccountsByOwner(address, {mint})"],
  async run(c, ctx) {
    const addr = c.values.address!;
    const role = c.values.role ?? c.subject ?? "Declared address";
    const said = `${role}: ${short(addr, 6)}.`;
    const a = await ctx.fx.account(addr);
    if (!a.r.ok) return cant("Account not readable now", said, okEx(a.exhibit), a.r.error);
    if (!a.exists) return draft("differs", { headline: "No account at this address", said, shows: `There is no account at ${short(addr, 6)} on Solana mainnet at slot ${fmtInt(a.r.slot)}.`, exhibits: okEx(a.exhibit), slot: a.r.slot });
    const prog = programName(a.owner!);
    let extra = "";
    const ex = [a.exhibit];
    if (a.owner === "11111111111111111111111111111111" || a.owner === SQUADS_V4_PROGRAM) {
      const h = await holdingOf(addr, ctx);
      if (h.balance) extra = ` It holds ${fmt(h.balance)} ${T(ctx)}.`;
      ex.push(...h.exhibits.slice(1));
    }
    return draft("holds", { headline: `Exists; owned by ${prog}`, said, shows: `An account exists at ${short(addr, 6)}, owned by ${prog}, at slot ${fmtInt(a.r.slot)}.${extra}`, exhibits: ex, slot: a.r.slot, tolerance: "exact" });
  },
};

function programName(p: string): string {
  const k: Record<string, string> = {
    "11111111111111111111111111111111": "the System program (a plain wallet)",
    [SQUADS_V4_PROGRAM]: "Squads v4 (a multisig)",
    [TOKEN_PROGRAM]: "the SPL Token program",
    [TOKEN_2022_PROGRAM]: "the Token-2022 program",
    BPFLoaderUpgradeab1e11111111111111111111111: "the upgradeable BPF loader (a program)",
    GovER5Lthms3bLBqWub97yVrMmEogzX7xNjdXpPPCVZw: "spl-governance",
    SMPLecH534NA9acpos4G6x7uf3LWbCAwZQE9e8ZekMu: "Squads v3 (a multisig)",
  };
  return k[p] ?? short(p, 6);
}

// ---------------------------------------------------------------- Arithmetic family
const A301: VerifierDef = {
  code: "A-301",
  version: 1,
  family: "Arithmetic",
  title: "Allocation sums",
  rule: "The rows of an allocation must add up: token amounts to the stated total (± 1 token), percentages to 100 (± 0.05), and each row's amount ÷ total to its stated percentage (± 0.05 points).",
  tolerance: "± 1 token; ± 0.05 percentage points",
  sources: ["the filing's own numbers"],
  async run(c, ctx) {
    const rows = c.values.rows ?? [];
    const totalClaim = c.values.total ? null : ctx.claims.find((x) => x.type === "total_supply" && x.values.amount && CEILING.test(x.quote)) ?? ctx.claims.find((x) => x.type === "total_supply" && x.values.amount);
    const total = c.values.total ?? totalClaim?.values.amount ?? null;
    const said = `The allocation lists ${rows.length} buckets${total ? " of " + fmt(total) + " " + T(ctx) : ""}.`;
    if (rows.length < 2) return cant("Fewer than two rows", said);
    const ex: Exhibit[] = [arith(rows.map((r) => `${r.label}: ${r.amount !== undefined && r.amount !== null ? fmt(r.amount) : "—"}${r.percent !== undefined && r.percent !== null ? " (" + r.percent + "%)" : ""}`).join("\n"), ctx, "Rows as written in the filing")];
    if (totalClaim) ex.push(filingExhibit(totalClaim, ctx));
    const problems: string[] = [];
    const amounts = rows.map((r) => r.amount).filter((x): x is number => typeof x === "number");
    const pcts = rows.map((r) => r.percent).filter((x): x is number => typeof x === "number");
    let headline = "";
    if (amounts.length === rows.length && total) {
      const sum = amounts.reduce((s, x) => s + x, 0);
      if (Math.abs(sum - total) > 1) {
        problems.push(`the amounts add up to ${fmt(sum)}, not ${fmt(total)} (${fmt(total - sum)} ${sum < total ? "unassigned" : "over"})`);
        headline = `${fmt(sum)} of ${fmt(total)} listed; ${fmt(Math.abs(total - sum))} ${sum < total ? "unassigned" : "over"}`;
      }
    }
    if (pcts.length === rows.length) {
      const sp = pcts.reduce((s, x) => s + x, 0);
      if (Math.abs(sp - 100) > 0.05) {
        problems.push(`the percentages add up to ${+sp.toFixed(4)}%`);
        headline ||= `Percentages sum to ${+sp.toFixed(3)}%`;
      }
    }
    if (total) {
      for (const r of rows) {
        if (typeof r.amount === "number" && typeof r.percent === "number") {
          const real = (r.amount / total) * 100;
          if (Math.abs(real - r.percent) > 0.05) problems.push(`${r.label}: ${fmt(r.amount)} is ${real.toFixed(2)}% of ${fmtCompact(total)}, not ${r.percent}%`);
        }
      }
      if (!headline && problems.length) headline = `${problems.length} row${problems.length > 1 ? "s" : ""} don't match their %`;
    }
    if (!total && pcts.length < rows.length) return cant("No total to add the rows up against", said, ex);
    if (problems.length === 0)
      return draft("holds", { headline: `Rows add up${total ? " to " + fmtCompact(total) : " to 100%"}`, said, shows: `Every check passes: ${amounts.length === rows.length && total ? "amounts sum to the total" : ""}${pcts.length === rows.length ? (amounts.length === rows.length && total ? ", " : "") + "percentages sum to 100" : ""}.`, exhibits: ex, tolerance: "± 1 token; ± 0.05 points" });
    return draft("doesnt_add_up", { headline, said, shows: "By the filing's own numbers, " + problems.join("; ") + ".", exhibits: ex, tolerance: "± 1 token; ± 0.05 points", delta: amounts.length === rows.length && total ? { tokens: amounts.reduce((s, x) => s + x, 0) - total, usd: usd(amounts.reduce((s, x) => s + x, 0) - total, ctx) } : undefined });
  },
};

/** Safe evaluation of "a * b / c = d" style expressions (numbers, + - * / ( ) only). */
export function evalExpr(expr: string): { lhs: number; rhs: number; rhsText: string } | null {
  const parts = expr.split("=");
  if (parts.length < 2) return null;
  const rhsText = parts[parts.length - 1].trim();
  const lhsText = parts.slice(0, -1).join("=");
  const ok = (s: string) => /^[\d\s.+\-*/()x×]+$/.test(s);
  if (!ok(lhsText) || !ok(rhsText)) return null;
  const clean = (s: string) => s.replace(/[x×]/g, "*");
  try {
    // eslint-disable-next-line no-new-func
    const lhs = Function(`"use strict"; return (${clean(lhsText)});`)();
    const rhs = Function(`"use strict"; return (${clean(rhsText)});`)();
    if (typeof lhs !== "number" || typeof rhs !== "number" || !Number.isFinite(lhs) || !Number.isFinite(rhs)) return null;
    return { lhs, rhs, rhsText };
  } catch {
    return null;
  }
}

const A302: VerifierDef = {
  code: "A-302",
  version: 1,
  family: "Arithmetic",
  title: "Stated arithmetic",
  rule: "A calculation the filing writes out is recomputed from its own numbers.",
  tolerance: "± 1 token or 0.001%, whichever is larger",
  sources: ["the filing's own numbers"],
  async run(c, ctx) {
    const said = `The filing states: ${c.values.expression ?? c.quote}.`;
    const r = c.values.expression ? evalExpr(c.values.expression) : null;
    if (!r) return cant("No calculation to recompute", said);
    const d = r.lhs - r.rhs;
    const tol = Math.max(1, Math.abs(r.rhs) * 1e-5);
    const ex = [arith(`${c.values.expression}\nrecomputed: ${fmt(r.lhs, 4)}\ndifference: ${fmt(d, 4)}`, ctx, "Recomputed from the filing's numbers")];
    if (Math.abs(d) <= tol)
      return draft("holds", { headline: Math.abs(d) < 1e-9 ? "Recomputes exactly" : `Recomputes within ${fmt(Math.abs(d), 2)}`, said, shows: `Recomputed: ${fmt(r.lhs, 4)}; stated ${fmt(r.rhs, 4)}${Math.abs(d) > 1e-9 ? ` (Δ ${fmt(d, 4)}, within rounding)` : ""}.`, exhibits: ex, tolerance: "± 1 token or 0.001%" });
    return draft("doesnt_add_up", { headline: `Recomputes to ${fmt(r.lhs, 2)}`, said, shows: `Recomputed from the filing's own numbers: ${fmt(r.lhs, 4)}, not ${fmt(r.rhs, 4)} (Δ ${fmt(d, 4)}).`, exhibits: ex, tolerance: "± 1 token or 0.001%" });
  },
};

// ---------------------------------------------------------------- Vesting family
const V401: VerifierDef = {
  code: "V-401",
  version: 1,
  family: "Vesting",
  title: "Vested amount as of a date",
  rule: "From the grant, start date, cliff and vesting length, the vested amount on the stated date is computed two ways (linear after the cliff; cliff then catch-up). A stated amount inside that band holds; outside it, grants after launch could explain the gap, so it is not ruled a difference.",
  tolerance: "schedule band",
  sources: ["the filing's own numbers"],
  async run(c, ctx) {
    const v = c.values;
    const said = `${v.amount ? fmt(v.amount) : "Part"} of ${v.grant ? fmt(v.grant) : "the grant"} had vested${v.asOf ? " by " + v.asOf : ""}.`;
    const start = v.startDate ?? ctx.tgeDate;
    if (!v.grant || !v.amount || !v.asOf || !v.vestMonths || !start) return cant("Needs grant dates", said, [], "The statement does not give every term (grant, vested amount, date, start, vesting length) needed to recompute it.");
    const asOf = v.asOf.length === 7 ? v.asOf + "-28" : v.asOf;
    const months = monthsBetween(start, asOf);
    const cliff = v.cliffMonths ?? 0;
    const a = months < cliff ? 0 : v.grant * Math.min(1, months / v.vestMonths);
    const b = v.grant * Math.min(1, Math.max(0, months - cliff) / v.vestMonths);
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const ex = [arith(`grant ${fmt(v.grant)}, start ${start}, cliff ${cliff} months, vest ${v.vestMonths} months\n${months.toFixed(2)} months to ${asOf}\nband ${fmt(lo)} – ${fmt(hi)}`, ctx, "Schedule recomputed")];
    if (v.amount >= lo * 0.99 && v.amount <= hi * 1.01) return draft("holds", { headline: `Inside the band ${fmtCompact(lo)}–${fmtCompact(hi)}`, said, shows: `The schedule gives ${fmt(lo)}–${fmt(hi)} vested by ${fmtDate(asOf)}.`, exhibits: ex, tolerance: "schedule band" });
    return cant(`Outside the band ${fmtCompact(lo)}–${fmtCompact(hi)}`, said, ex, `The schedule gives ${fmt(lo)}–${fmt(hi)} by ${fmtDate(asOf)}; grants made after launch could explain the difference.`);
  },
};

// ---------------------------------------------------------------- Market makers
const M501: VerifierDef = {
  code: "M-501",
  version: 1,
  family: "Market makers",
  title: "Market-maker loan",
  rule: "Loan sizes are converted to tokens. Without a declared loan wallet the loan itself can't be checked on chain; if both an amount and a percentage are written, they must agree.",
  tolerance: "± 0.05 percentage points",
  sources: ["the filing's own numbers", "RPC getAccountInfo(mint) for current supply"],
  async run(c, ctx) {
    const v = c.values;
    const who = v.counterparty ?? "A market maker";
    const said = `${who}: ${v.percent !== undefined && v.percent !== null ? v.percent + "% of supply" : ""}${v.amount ? (v.percent ? ", " : "") + fmt(v.amount) + " " + T(ctx) : ""}${v.termMonths ? ", " + v.termMonths + " months" : ""}.`;
    const total = ctx.claims.find((x) => x.type === "total_supply" && x.values.amount && CEILING.test(x.quote))?.values.amount ?? null;
    let note = "";
    if (v.percent && total) note = `${v.percent}% of ${fmtCompact(total)} = ${fmt((v.percent / 100) * total)} ${T(ctx)}.`;
    if (v.percent && v.amount && total) {
      const real = (v.amount / total) * 100;
      if (Math.abs(real - v.percent) > 0.05 && !/post-burn|at launch/i.test(c.quote))
        return draft("doesnt_add_up", { headline: `${fmt(v.amount)} is ${real.toFixed(3)}%, not ${v.percent}%`, said, shows: `${fmt(v.amount)} ${T(ctx)} is ${real.toFixed(3)}% of ${fmt(total)}.`, exhibits: [arith(note, ctx, "Loan size in tokens")] });
    }
    return cant("No loan wallet declared", said, note ? [arith(note, ctx, "Loan size in tokens")] : [], note || undefined);
  },
};

// ---------------------------------------------------------------- Buybacks
const B601: VerifierDef = {
  code: "B-601",
  version: 1,
  family: "Buybacks",
  title: "Buyback commitment",
  rule: "The rate (a share of revenue) can't be checked from the chain. When the filing names a buyback wallet, B-602 checks the direction: the wallet must have received the token in the last 30 days while the commitment is ongoing.",
  tolerance: "≥ 1 inflow in 30 days",
  sources: ["GET /onchain/networks/solana/wallets/{address}/transfers?token={mint}&direction=in&from="],
  async run(c, ctx) {
    const v = c.values;
    const said = `${v.percent ? v.percent + "% of revenue or fees" : "Revenue"} goes to ${T(ctx)} buybacks${v.termMonths ? " for " + v.termMonths + " months" : ""}.`;
    let addr = v.address ?? null;
    if (!addr) addr = ctx.claims.find((x) => (x.type === "declared_wallet" || x.type === "declared_address") && /buyback|litterbox|repurchase/i.test((x.values.role ?? "") + " " + x.quote))?.values.address ?? null;
    if (!addr) return cant("No buyback wallet declared", said);
    const from = new Date(ctx.now.getTime() - 30 * 86400000).toISOString().slice(0, 10);
    const to = ctx.now.toISOString().slice(0, 10);
    const t = await ctx.fx.cgTransfers(addr, { token: ctx.meta.mint, direction: "in", from, to });
    if (!t.ok) return cant("Transfers not readable now", said, okEx(t.exhibit), t.error);
    const rows = (t.data?.data ?? []).map((x: any) => x.attributes).filter((x: any) => x.direction === "in");
    const sum = rows.reduce((s: number, x: any) => s + Number(x.amount), 0);
    const latest = rows.sort((a: any, b: any) => (a.block_timestamp < b.block_timestamp ? 1 : -1))[0];
    if (rows.length)
      return draft("holds", { headline: `${rows.length} inflows, ${fmtCompact(sum)} ${T(ctx)} in 30 days`, said, shows: `The buyback wallet ${short(addr, 4)} received ${fmt(sum)} ${T(ctx)} in ${rows.length} transfers since ${fmtDate(from)}; latest ${fmtDate(latest.block_timestamp)}. The rate itself can't be checked from the chain.`, exhibits: okEx(t.exhibit), tolerance: "≥ 1 inflow in 30 days" });
    if (c.commitment === "forward" || /ongoing|continu|automatic|programmatic/i.test(c.quote))
      return draft("differs", { headline: `No inflows in 30 days`, said, shows: `Coingecko lists no ${T(ctx)} transfers into the buyback wallet ${short(addr, 4)} since ${fmtDate(from)}.`, exhibits: okEx(t.exhibit) });
    return cant("Past programme; no inflows in 30 days", said, okEx(t.exhibit));
  },
};

// ---------------------------------------------------------------- Governance
const G701: VerifierDef = {
  code: "G-701",
  version: 1,
  family: "Governance",
  title: "Multisig threshold",
  rule: "With an address, a Squads v4 multisig account is decoded and its threshold and member count compared with the filing. Without an address it can't be checked.",
  tolerance: "exact",
  sources: ["RPC getAccountInfo(address, {encoding: base64})"],
  async run(c, ctx) {
    const v = c.values;
    const said = `A ${v.m ?? "?"}-of-${v.n ?? "?"} multisig controls it.`;
    if (!v.address) return cant("No multisig address given", said);
    const a = await ctx.fx.account(v.address);
    if (a.owner !== SQUADS_V4_PROGRAM) return cant("Not a Squads v4 multisig", said, okEx(a.exhibit), `Owner program: ${a.owner ? programName(a.owner) : "none"}.`);
    const { rpc } = await import("./rpc");
    const r = await rpc<any>("getAccountInfo", [v.address, { encoding: "base64" }], "Multisig account data");
    const dec = r.result?.value?.data?.[0] ? decodeSquadsMultisig(r.result.value.data[0]) : null;
    if (!dec) return cant("Couldn't decode the multisig", said, okEx(r.exhibit));
    const ok = dec.threshold === v.m && (!v.n || dec.voters === v.n);
    return draft(ok ? "holds" : "differs", {
      headline: `${dec.threshold} of ${dec.voters} voters on chain`,
      said,
      shows: `The Squads v4 account requires ${dec.threshold} approvals; ${dec.voters} of its ${dec.members} members have the vote permission (slot ${fmtInt(r.slot)}).`,
      exhibits: okEx(r.exhibit),
      slot: r.slot,
      tolerance: "exact",
    });
  },
};

const H451: VerifierDef = {
  code: "H-451",
  version: 1,
  family: "Holders",
  title: "Holder concentration",
  rule: "Holder counts and top-holder shares are compared with Coingecko's onchain token info.",
  tolerance: "5%",
  sources: ["GET /onchain/networks/solana/tokens/{mint}/info", "GET /onchain/networks/solana/tokens/{mint}/top_holders"],
  async run(c, ctx) {
    const said = `Holders: ${c.values.amount ? fmt(c.values.amount) : ""}${c.values.percent ? " " + c.values.percent + "%" : ""}.`;
    const info = await ctx.fx.cgTokenInfo(ctx.meta.mint);
    const h = info.data?.data?.attributes?.holders;
    if (!h) return cant("Coingecko holder data unavailable", said, okEx(info.exhibit));
    if (c.values.amount && /holder/i.test(c.quote) && !c.values.percent) {
      const rel = (h.count - c.values.amount) / c.values.amount;
      return draft(Math.abs(rel) <= 0.05 ? "holds" : "changed", { headline: `${fmtInt(h.count)} holders now`, said, shows: `Coingecko counts ${fmtInt(h.count)} holders (${(rel * 100).toFixed(1)}% vs stated).`, exhibits: okEx(info.exhibit), tolerance: "5%" });
    }
    const m = c.quote.match(/top\s*(10|20|40)/i);
    if (c.values.percent && m) {
      const key = m[1] === "10" ? "top_10" : m[1] === "20" ? "11_20" : "21_40";
      const cgPct = Number(h.distribution_percentage?.[key]);
      if (key === "top_10") {
        const rel = (cgPct - c.values.percent) / c.values.percent;
        return draft(Math.abs(rel) <= 0.05 ? "holds" : "changed", { headline: `Top 10 hold ${cgPct.toFixed(2)}%`, said, shows: `Coingecko: the top 10 holders hold ${cgPct.toFixed(2)}%.`, exhibits: okEx(info.exhibit), tolerance: "5%" });
      }
    }
    return cant("Statement doesn't map to a holder measure", said, okEx(info.exhibit));
  },
};

// ---------------------------------------------------------------- helpers
function arith(text: string, ctx: VerifyCtx, label: string): Exhibit {
  return { source: "arithmetic", label, at: ctx.now.toISOString(), excerpt: text };
}
function filingExhibit(c: Claim, ctx: VerifyCtx): Exhibit {
  return { source: "filing", label: `Filing §${c.section}${c.sub ?? ""} (${c.id})`, at: ctx.now.toISOString(), excerpt: c.quote };
}

export const VERIFIERS: VerifierDef[] = [T001, T002, T003, S101, S102, S103, S104, S105, W201, W202, W203, W204, W205, A301, A302, V401, M501, B601, G701, H451];
export const verifierByCode = (code: string) => VERIFIERS.find((v) => v.code === code);

/** Which verifier rules a claim (deterministic routing by claim type and wording). */
export function routeClaim(c: Claim): VerifierDef {
  const role = `${c.values.role ?? ""} ${c.subject ?? ""}`;
  switch (c.type) {
    case "mint_address":
      return T001;
    case "mint_authority":
      return T002;
    case "freeze_authority":
      return T003;
    case "total_supply":
      return S101;
    case "circulating_supply":
      return S102;
    case "supply_at_launch":
      return S104;
    case "burn":
      return S103;
    case "unlock_schedule":
      return S105;
    case "declared_wallet":
      if (/non-?circulating/i.test(c.quote)) return W203;
      if (/authority|program|upgrade|config|distributor|council|signer/i.test(role)) return W205;
      return W201;
    case "declared_address":
      return W205;
    case "wallet_holding":
      return W204;
    case "wallet_lock":
      return W202;
    case "allocation_table":
      return A301;
    case "arithmetic":
      return A302;
    case "vesting_progress":
      return V401;
    case "market_maker_loan":
      return M501;
    case "buyback":
      return B601;
    case "multisig_threshold":
      return G701;
    case "holder_concentration":
      return H451;
  }
}
