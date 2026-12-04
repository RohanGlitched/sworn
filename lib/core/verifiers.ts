// The verifier schedule (SPEC §3.4). Each verifier reads evidence through Fetchers and
// returns a ruling by fixed rules. The model never takes part here.
import type { AllocationRow, Claim, Exhibit, FilingMeta, Ruling, TimelineRow, Verdict } from "./types";
import { Fetchers, squadsVault, decodeSquadsMultisig } from "./fetchers";
import { fmt, fmtDate, fmtInt, fmtCompact, fmtUsd, monthsBetween, nOf, numbersIn } from "./numbers";
import { short, SQUADS_V4_PROGRAM, TOKEN_PROGRAM, TOKEN_2022_PROGRAM, BPF_UPGRADEABLE, SYSTEM_PROGRAM, explorer } from "./rpc";
import { PublicKey } from "@solana/web3.js";
import { accountBalanceIn, closedIn, decodeStreamflowCreate, receiversIn, streamflowOps, streamflowParties } from "./txparse";
import { classify } from "./counterparty";
import { CLASS_WORD, crossesRoles, roleClass } from "./roles";
import { datedCommitments } from "../extract/commitments";

/**
 * Reviewer-curated context for one filing (filings/context/<slug>.json): the issuer's own docs
 * and recorded on-chain events. Context never decides a ruling by itself; it adds a "probable
 * cause" or dates an event, and every on-chain event is re-read from the chain at run time.
 */
export interface FilingContext {
  docs?: {
    id: string;
    url: string;
    read: string; // YYYY-MM-DD
    title: string;
    quotes?: string[];
    buckets?: AllocationRow[];
    total?: number;
    explains?: { label: string; amount: number }[]; // buckets the filing omits
    vestingEnd?: string;
  }[];
  events?: { kind: "burn"; tx: string; amount: number; note?: string }[];
  multichain?: { chains: string[]; note: string } | null;
}

export interface VerifyCtx {
  meta: FilingMeta;
  claims: Claim[];
  fx: Fetchers;
  priceUsd: number | null;
  tgeDate?: string | null; // from the filing text, if stated
  now: Date;
  context?: FilingContext | null;
  text?: string; // the filing's answers (for multi-chain and similar wording checks)
  /** Burns of this mint found in declared wallets' own histories during this run (filled by W-201). */
  foundBurns?: Map<string, { tx: string; at: string; amount: number; holder: string; role: string | null }>;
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

/** True when a Can't check came from a source that failed to answer (no key, cap spent, an error), not from what the source said. */
export const failedRead = (d: { verdict: string; headline?: string; note?: string }) => d.verdict === "cant_check" && /unavailable in this run|key is not configured|is spent; the check waits|did not answer|waits for the next run/i.test(`${d.headline ?? ""} ${d.note ?? ""}`);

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
        class: "identity",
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
      // Coingecko writes "yes"/"no", an address, "none" or JSON null: normalise before comparing.
      const cgRaw = attr && cgField in attr ? (attr as any)[cgField] : undefined;
      const cgNone = cgRaw === null || (typeof cgRaw === "string" && /^(no|none|null|false|)$/i.test(cgRaw.trim()));
      const cgKnown = attr !== null && cgRaw !== undefined;
      const agree = !cgKnown || cgNone === (chain === null);
      const cgWord = cgRaw === null ? "null" : `"${cgRaw}"`;
      const srcNote = !cgKnown ? "Coingecko token info unavailable; chain only." : agree ? `Coingecko token info agrees (${cgField}: ${cgWord}).` : `Sources disagree: Coingecko says ${cgField} ${cgWord}. The chain is followed.`;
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
// A figure the filing calls circulating or current supply is a statement about today, not a cap.
const CIRCULATING = /circulating|current(?:ly)?|in circulation/i;
// A hard cap or maximum is a ceiling on supply, not a statement of today's figure: supply under it holds.
const HARD_CAP = /hard cap|capped|cap of|max(?:imum)?|fixed/i;
const AT_LAUNCH = /launch|\bTGE\b|genesis|initial|issued/i;

const AGGREGATOR = /coingecko|coin ?market ?cap|aggregator|market data/i;

const S101: VerifierDef = {
  code: "S-101",
  version: 4,
  family: "Supply",
  title: "Total or maximum supply",
  rule: "The chain's mint supply is the truth. A launch, cap or fixed-supply statement holds when supply never exceeded it or equals it; a burn recorded on chain after the filing date makes it Changed since filing. A present-tense statement holds within tolerance. A dated (\"as of\") figure can't be re-checked at that date, so a gap since then is shown against the filing's own issuance or burn terms and ruled Can't check, never Changed. A figure the filing attributes to Coingecko or another aggregator is compared with Coingecko itself.",
  tolerance: "0.001% (exact statements), 5% when the filing says about or ~",
  sources: ["RPC getAccountInfo(mint, {encoding: jsonParsed})", "GET /coins/{id}", "RPC getTransaction (recorded burn)"],
  async run(c, ctx) {
    const amount = c.values.amount;
    const said = `Supply ${c.values.asOf ? "as of " + fmtDate(c.values.asOf) : ""} is ${fmt(amount)} ${T(ctx)}.`.replace("Supply  is", "Supply is");
    if (!amount) return cant("No amount stated", said);
    // A supply figure printed next to another mint's address is about that token, not this one.
    const others = c.quote.includes(ctx.meta.mint) ? [] : [...new Set(c.quote.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? [])].filter((a) => a !== ctx.meta.mint).slice(0, 2);
    for (const o of others) {
      const om = await ctx.fx.mint(o);
      if (om.info)
        return cant("Supply of another token", said, okEx(om.exhibit), `The statement gives the supply of the mint ${short(o, 6)} (${fmt(om.info.supply)} on chain now), not of the ${T(ctx)} mint ${short(ctx.meta.mint, 6)}, so it is not compared with ${T(ctx)} supply.`);
    }
    const m = await ctx.fx.mint(ctx.meta.mint);
    const coin = await ctx.fx.cgCoin(ctx.meta.coingeckoId);
    if (!m.info) return cant("Mint not readable now", said, okEx(m.exhibit), m.error);
    const chain = m.info.supply;
    const md = coin.data?.market_data;
    const cgTotal = md?.total_supply as number | undefined;
    const cgMax = md?.max_supply as number | undefined;
    const ex = okEx(m.exhibit, coin.ok ? coin.exhibit : null);
    const tol = c.values.approximate ? 0.05 : 0.00001;

    // A figure about what Coingecko or "aggregators" list: Coingecko itself is the truth here.
    if (AGGREGATOR.test(c.quote) && coin.ok) {
      const isMax = /max/i.test(c.quote);
      const listed = isMax ? cgMax : cgTotal;
      if (listed) {
        const r = Math.abs(listed - amount) / amount;
        if (r <= Math.max(tol, 0.005))
          return draft("holds", { headline: `Coingecko lists ${fmtCompact(listed)}`, said, shows: `Coingecko's ${isMax ? "max_supply" : "total_supply"} is ${fmt(listed)} ${T(ctx)}, matching the figure the filing attributes to aggregators.`, exhibits: ex, slot: m.info.slot, tolerance: "0.5%" });
        return cant(`Coingecko now lists ${fmtCompact(listed)}`, said, ex, `The filing quotes an aggregator figure of ${fmt(amount)}; Coingecko's ${isMax ? "max_supply" : "total_supply"} is ${fmt(listed)} now (${(((listed - amount) / amount) * 100).toFixed(2)}%). What aggregators listed on the filing date can't be re-read, so this is not ruled a difference. Chain supply is ${fmt(chain)}.`);
      }
    }

    const gap = chain - amount;
    const rel = Math.abs(gap) / amount;
    const lagNote = cgTotal && Math.abs(cgTotal - chain) / chain > 0.001 ? ` Coingecko's total_supply (${fmt(cgTotal)}) differs from the chain by ${fmt(cgTotal - chain)}.` : "";
    const base = { exhibits: ex, slot: m.info.slot, tolerance: c.values.approximate ? "5%" : "0.001%" };
    const delta = { tokens: gap, usd: usd(gap, ctx), percent: (gap / amount) * 100 };
    if (rel <= tol) return draft("holds", { ...base, headline: `${fmt(chain)} ${T(ctx)} on chain`, said, shows: `Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}.${lagNote}` });
    const ceiling = CEILING.test(c.quote) && (!c.values.asOf || AT_LAUNCH.test(c.quote));
    const noMint = m.info.mintAuthority === null;
    // Only a filing that says supply is issued natively off this mint (a reviewer's context flag,
    // e.g. Render's legacy RNDR) makes the Solana mint "not the whole supply". Wrapped or bridged
    // copies, or a product that runs on other chains, don't.
    const multi = !!ctx.context?.multichain;

    if (ceiling && gap < 0) {
      // A burn recorded on chain after the filing date: true when filed, changed since.
      const burns = await recordedBurns(ctx);
      const after = burns.filter((b) => b.at.slice(0, 10) > ctx.meta.filedDate);
      if (after.length) {
        const sum = after.reduce((x, b) => x + b.amount, 0);
        return {
          verdict: "changed",
          explanationRequested: false,
          ...base,
          exhibits: [...ex, ...after.flatMap((b) => b.exhibits)],
          headline: `${burnPhrase(after)}, after filing`,
          said,
          shows: `Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}. ${after.map((b) => `${fmt(b.amount)} ${T(ctx)} were burned on ${fmtDate(b.at)} (tx ${short(b.tx, 6)})`).join("; ")}, after the filing date of ${fmtDate(ctx.meta.filedDate)}.${lagNote}`,
          note: "The statement matched the chain when it was filed; the burn since is recorded for the register. Nothing is asked of the issuer.",
          delta,
        };
      }
      // A ceiling holds when the shortfall is explained: by recorded burns, or because the filing says
      // the mint is not the whole supply. A figure that merely sits above the chain (a claim that
      // overstates it, a launch figure nothing on chain can confirm) is not confirmed: Can't check.
      const burned = burns.reduce((x, b) => x + b.amount, 0);
      if (!multi && rel <= 0.0005) return draft("holds", { ...base, headline: `${fmt(chain)} ${T(ctx)} on chain`, said, shows: `Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}, within 0.05% of the stated amount.${lagNote}`, delta });
      if (!multi && burned < -gap * 0.95 && CIRCULATING.test(c.quote))
        return draft("changed", {
          ...base,
          exhibits: [...ex, ...burns.flatMap((b) => b.exhibits)],
          headline: `${fmt(chain)} on chain, ${fmtCompact(-gap)} below the stated amount`,
          said,
          shows: `Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}, ${fmt(-gap)} below the stated amount. ${noMint ? "The mint authority is null, so supply can only have fallen, and the filing calls the figure circulating or current supply" : "The filing calls the figure circulating or current supply"}, and ${burns.length ? `recorded burns account for only ${fmt(burned)} of the gap` : "no burn in the wallets Sworn reads accounts for it"}. The statement does not describe the chain today.${lagNote}`,
          note: "Sworn reads burns in the wallets the filing declares; a burn elsewhere would explain the gap. Nothing is asked of the issuer.",
          delta,
        });
      const isCap = HARD_CAP.test(c.quote) && !AT_LAUNCH.test(c.quote);
      if (!multi && !isCap && burned < -gap * 0.95)
        return cant(`${fmt(chain)} on chain, ${fmtCompact(-gap)} below the stated amount`, said, [...ex, ...burns.flatMap((b) => b.exhibits)], `Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}: ${fmt(-gap)} below the stated amount. ${burns.length ? `Recorded burns account for ${fmt(burned)} of it` : "No burn in the wallets Sworn reads accounts for it"}, so the stated figure is not confirmed by the chain and is not ruled a difference either: a cap or launch figure above today's supply can't be told from an overstated one.${lagNote}`);
      const cause = multi
        ? `This Solana mint is not the whole supply: the filing names other chains${ctx.context?.multichain ? ` (${ctx.context.multichain.note})` : ""}, so the gap is not all burns`
        : noMint
          ? "Minting is disabled, so supply has only fallen (burns)"
          : "A mint authority exists, so the supply is not fixed going forward";
      return draft("holds", {
        ...base,
        headline: multi ? `${fmtCompact(chain)} on this mint, below the ceiling` : `${fmt(chain)} on chain, ${fmtCompact(-gap)} ${noMint ? "burned" : "below"}`, // reached only when recorded burns explain the gap, or the filing names other chains
        said,
        shows: `Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}: ${fmt(-gap)} below the stated amount. ${cause}.${lagNote}`,
        note: "A launch or cap figure is a ceiling; a lower supply doesn't contradict it.",
        delta,
      });
    }
    if (ceiling && gap > 0)
      return draft("differs", {
        ...base,
        headline: `${fmt(chain)} on chain, ${fmtCompact(gap)} above`,
        said,
        shows: `Chain supply is ${fmt(chain)} ${T(ctx)}, ${fmt(gap)} more than the stated cap or launch supply.${lagNote}`,
        delta,
      });
    // present-tense or dated statement that no longer matches
    const asOf = c.values.asOf ?? ctx.meta.filedDate;
    const days = Math.max(1, Math.round((ctx.now.getTime() - new Date(asOf + "T00:00:00Z").getTime()) / 86400000));
    const perDay = gap / days;
    const allText = ctx.claims.map((x) => x.quote).join(" ") + " " + (ctx.text ?? "");
    const burnClaim = ctx.claims.some((x) => x.type === "burn" || (x.type === "buyback" && /burn/i.test(x.quote))) || /\bburn/i.test(allText);
    const mintPossible = m.info.mintAuthority !== null;
    const issuance = /emission|inflation|per day|daily|issuance|halving|minted (?:each|every|per)/i.test(allText);
    const explained = (gap < 0 && burnClaim) || (gap > 0 && mintPossible && issuance);
    if (c.values.asOf) {
      const why = explained
        ? `${gap > 0 ? "up" : "down"} ${fmt(Math.abs(gap))} since (${fmtCompact(Math.abs(perDay))} a day over ${days} days), in line with the filing's own ${gap < 0 ? "burn" : "issuance"} terms`
        : `${gap > 0 ? "up" : "down"} ${fmt(Math.abs(gap))} since, which no term in the filing explains`;
      return cant(
        `As-of figure; ${gap > 0 ? "+" : ""}${fmtCompact(gap)} since${explained ? ", per its terms" : ""}`,
        said,
        ex,
        `Neither Coingecko nor RPC gives total supply at a past date, so the ${fmtDate(asOf)} figure is not re-checked. Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}, ${why}.${lagNote}`,
      );
    }
    // More tokens now and a live mint authority: they may have been minted after filing,
    // and supply on the filing date can't be re-read, so this is not ruled a difference.
    if (gap > 0 && mintPossible)
      return cant(
        `${fmtCompact(chain)} now, ${fmtCompact(gap)} above; mint authority live`,
        said,
        ex,
        `Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}, ${fmt(gap)} more than stated (${((gap / amount) * 100).toFixed(2)}%). The mint authority (${short(m.info.mintAuthority!, 4)}) can still mint, and neither Coingecko nor RPC gives supply on the filing date, so Sworn can't tell whether the tokens were minted before or after the filing.${lagNote}`,
      );
    return draft("differs", {
      ...base,
      headline: `${fmt(chain)} on chain (${gap > 0 ? "+" : ""}${fmtCompact(gap)})`,
      said,
      shows: `Chain supply is ${fmt(chain)} ${T(ctx)} at slot ${fmtInt(m.info.slot)}, ${fmt(Math.abs(gap))} ${gap > 0 ? "more" : "less"} than stated (${((gap / amount) * 100).toFixed(2)}%).${lagNote}`,
      note: explained ? "The filing's own terms could explain the direction, but a present-tense figure is ruled as of the filing date." : "No burn or issuance term in the filing explains the gap.",
      delta,
    });
  },
};

/** Burns of this mint: those found in declared wallets' histories this run, plus any a reviewer recorded, each re-read from the chain now. */
async function recordedBurns(ctx: VerifyCtx) {
  const out: { tx: string; at: string; amount: number; exhibits: Exhibit[] }[] = [];
  for (const b of ctx.foundBurns?.values() ?? []) {
    const t = await ctx.fx.tx(b.tx);
    out.push({ tx: b.tx, at: b.at, amount: b.amount, exhibits: [{ ...t.exhibit, label: `Burn transaction: ${fmt(b.amount)} ${ctx.meta.ticker} burned from ${b.role ? "declared " + b.role + " " : ""}${short(b.holder, 4)}`, explorer: explorer.tx(b.tx) }] });
  }
  const dec = (await ctx.fx.mint(ctx.meta.mint)).info?.decimals ?? 9;
  for (const e of ctx.context?.events ?? []) {
    if (e.kind !== "burn" || out.some((x) => x.tx === e.tx)) continue;
    const t = await ctx.fx.tx(e.tx);
    const tx = t.tx;
    if (!tx?.blockTime || tx.meta?.err) continue;
    const ixs = [...(tx.transaction?.message?.instructions ?? []), ...(tx.meta?.innerInstructions ?? []).flatMap((x: any) => x.instructions)];
    const burned = ixs
      .filter((ix: any) => ix.parsed && /^burn/.test(ix.parsed.type) && ix.parsed.info?.mint === ctx.meta.mint)
      .reduce((x: number, ix: any) => x + (ix.parsed.info.tokenAmount ? Number(ix.parsed.info.tokenAmount.uiAmountString) : Number(ix.parsed.info.amount) / 10 ** dec), 0);
    if (!burned) continue;
    out.push({ tx: e.tx, at: new Date(tx.blockTime * 1000).toISOString(), amount: burned, exhibits: [{ ...t.exhibit, label: `Burn transaction: ${fmt(burned)} ${ctx.meta.ticker} burned`, explorer: explorer.tx(e.tx) }] });
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : 1));
}

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/**
 * The claim's date, read from the filing's own words: "as of March 2026 … The final unlock
 * occurred on March 16, 2026" is 16 Mar 2026, not 1 Mar. A day the quote names in the same month
 * as the stated "as of" month wins.
 */
export function refineAsOf(asOf: string | null | undefined, quote: string): string | null {
  if (!asOf) return null;
  const ym = asOf.slice(0, 7);
  const days: string[] = [];
  for (const m of quote.matchAll(/\b([A-Z][a-z]+)\s+(\d{1,2}),?\s+(\d{4})\b/g)) {
    const mo = MONTH_NAMES.indexOf(m[1].toLowerCase());
    if (mo >= 0) days.push(`${m[3]}-${String(mo + 1).padStart(2, "0")}-${String(Number(m[2])).padStart(2, "0")}`);
  }
  for (const m of quote.matchAll(/\b(\d{1,2})\s+([A-Z][a-z]+),?\s+(\d{4})\b/g)) {
    const mo = MONTH_NAMES.indexOf(m[2].toLowerCase());
    if (mo >= 0) days.push(`${m[3]}-${String(mo + 1).padStart(2, "0")}-${String(Number(m[1])).padStart(2, "0")}`);
  }
  const same = days.filter((d) => d.slice(0, 7) === ym).sort();
  if (same.length && (asOf.length === 7 || asOf.endsWith("-01"))) return same[same.length - 1];
  return asOf.length === 7 ? asOf + "-01" : asOf;
}
const FULL_SUPPLY = /\b(full|entire|whole|total)\b[^.]{0,40}\bsupply\b[^.]{0,30}\b(in circulation|circulating)\b|\ball (?:of the )?(?:tokens|supply)\b[^.]{0,30}\b(circulat)|\bfully circulating\b|\b100% (?:of (?:the )?supply )?(?:is )?(?:in )?circulat/i;

const S102: VerifierDef = {
  code: "S-102",
  version: 2,
  family: "Supply",
  title: "Circulating supply",
  rule: "Coingecko's circulating supply now (or implied by market cap ÷ price on the stated date) is compared with the stated figure. The date is read from the filing's own words: an \"as of\" month that names a later day in the same sentence is ruled on that day. A claim that the full supply circulates is checked against the chain's supply first. A gap above 2% is Differs when the mint authority is revoked (the supply can't explain it); on Coingecko's historical proxy with a live mint authority it is Can't check. A gap in USD is priced on the claim's date, and says so.",
  tolerance: "2%",
  sources: ["RPC getAccountInfo(mint)", "GET /coins/{id}", "GET /coins/{id}/history?date=dd-mm-yyyy"],
  async run(c, ctx) {
    const amount = c.values.amount;
    const asOf = refineAsOf(c.values.asOf, c.quote);
    const said = `Circulating supply${asOf ? " as of " + fmtDate(asOf) : ""} is ${fmt(amount)} ${T(ctx)}.`;
    if (!amount) return cant("No amount stated", said);
    const m = await ctx.fx.mint(ctx.meta.mint);
    const revoked = m.info ? !m.info.mintAuthority : false;
    const dateNote = c.values.asOf && asOf && asOf !== c.values.asOf && asOf !== c.values.asOf + "-01" ? ` The filing's own sentence names ${fmtDate(asOf)}, so the claim is ruled on that day.` : "";
    // "The full supply is in circulation": the chain's supply is the measure.
    if (FULL_SUPPLY.test(c.quote) && m.info) {
      const rel = (m.info.supply - amount) / amount;
      const ok = Math.abs(rel) <= 0.02;
      return draft(ok ? "holds" : revoked ? "differs" : "cant_check", {
        headline: ok ? `Full supply: ${fmtCompact(m.info.supply)} on chain` : `${fmtCompact(m.info.supply)} on chain vs ${fmtCompact(amount)} stated`,
        said,
        shows: `The filing says the full supply circulates. The chain's supply is ${fmt(m.info.supply)} ${T(ctx)} at slot ${fmtInt(m.info.slot)} (${(rel * 100).toFixed(2)}% vs stated${rel < 0 ? "; the difference is burned" : ""}).${dateNote}`,
        tolerance: "2%",
        exhibits: okEx(m.exhibit),
        slot: m.info.slot,
        decidedBy: ["chain"],
        delta: { tokens: m.info.supply - amount, usd: usd(m.info.supply - amount, ctx), percent: rel * 100 },
      });
    }
    if (asOf && monthsBetween(asOf, ctx.now.toISOString()) > 1) {
      const h = await ctx.fx.cgHistory(ctx.meta.coingeckoId, asOf);
      const md = h.data?.market_data;
      const mc = md?.market_cap?.usd;
      const px = md?.current_price?.usd;
      // A failed read is not an empty one: only a 200 with no market data means Coingecko has no history for the date.
      if (!h.ok) return cant("Coingecko history unavailable in this run", said, okEx(h.exhibit), h.error);
      if (!mc || !px) return cant("No Coingecko history for that date", said, okEx(h.exhibit));
      const implied = mc / px;
      const rel = (implied - amount) / amount;
      const ok = Math.abs(rel) <= 0.02;
      const priced = ` Priced at that day's ${fmtUsd(px)}, the gap is ${fmtUsd(Math.abs(implied - amount) * px)}.`;
      const verdict: Verdict = ok ? "holds" : revoked ? "differs" : "cant_check";
      return draft(verdict, {
        headline: ok ? `${fmtCompact(implied)} implied on ${fmtDate(asOf)}` : verdict === "differs" ? `${fmtCompact(implied)} implied on ${fmtDate(asOf)}, ${(rel * 100).toFixed(1)}%` : `Proxy for ${fmtDate(asOf)} too rough to rule`,
        said,
        shows: `Coingecko's market cap ÷ price on ${fmtDate(asOf)} implies ${fmt(implied)} ${T(ctx)} circulating (${(rel * 100).toFixed(1)}% vs stated).${ok ? "" : priced}${dateNote}${verdict === "differs" ? ` The mint authority is revoked, so new supply can't explain the gap. Explanation requested: how was the stated circulating figure counted?` : ""}`,
        tolerance: "2%",
        note: ok ? "Implied circulating = market cap ÷ price from /coins/{id}/history." : verdict === "differs" ? "Implied circulating = market cap ÷ price from /coins/{id}/history. Coingecko's circulating figure is its own count; the gap is asked about, not charged." : "Implied circulating = market cap ÷ price from /coins/{id}/history. The mint authority is live, so supply may have moved; a gap on this proxy is not ruled a difference.",
        exhibits: okEx(h.exhibit, m.exhibit),
        delta: { tokens: implied - amount, usd: (implied - amount) * px, percent: rel * 100 },
      });
    }
    const coin = await ctx.fx.cgCoin(ctx.meta.coingeckoId);
    const circ = coin.data?.market_data?.circulating_supply as number | undefined;
    if (!circ) return cant("Coingecko circulating supply unavailable", said, okEx(coin.exhibit), coin.error);
    const rel = (circ - amount) / amount;
    const ok = Math.abs(rel) <= 0.02;
    return draft(ok ? "holds" : "differs", {
      headline: `${fmtCompact(circ)} circulating now`,
      said,
      shows: `Coingecko lists ${fmt(circ)} ${T(ctx)} circulating (${(rel * 100).toFixed(1)}% vs stated).${ok ? "" : " Explanation requested: how was the stated circulating figure counted?"}`,
      tolerance: "2%",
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
    // A base below today's supply is not the total supply: the burn is of one bucket.
    if (gone < 0)
      return cant("A burn of one allocation, not of total supply", said, ex, `The base the statement gives (${fmt(total)} ${T(ctx)}) is below the chain supply of ${fmt(m.info.supply)}, so it is one allocation, not the total supply. The filing names no wallet for that allocation, so the burn can't be measured on chain.`);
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
    let mc: number | undefined = md?.market_cap?.usd || undefined;
    let px: number | undefined = md?.current_price?.usd || undefined;
    let day = date;
    const ex = okEx(h.exhibit);
    if (!mc || !px) {
      // Fallback: the first daily point with a market cap in the three days after launch.
      const r = await ctx.fx.cgMarketChartRange(ctx.meta.coingeckoId, date, 3);
      ex.push({ ...r.exhibit, label: "Market chart, launch day to three days after (first point with a market cap)" });
      const caps: [number, number][] = r.data?.market_caps ?? [];
      const prices: [number, number][] = r.data?.prices ?? [];
      const i = caps.findIndex(([, v]) => v > 0);
      if (i >= 0) {
        const t = caps[i][0];
        const p = prices.reduce((best, x) => (Math.abs(x[0] - t) < Math.abs(best[0] - t) ? x : best), prices[0] ?? [t, 0]);
        if (p?.[1] > 0) {
          mc = caps[i][1];
          px = p[1];
          day = new Date(t).toISOString().slice(0, 10);
        }
      }
    }
    if ((!mc || !px) && !h.ok) return cant("Coingecko history unavailable in this run", said, ex, h.error);
    if (!mc || !px) return cant(`No Coingecko market cap on ${fmtDate(date)} or the three days after`, said, ex, "Coingecko's record for launch day, and its market chart for the three days after, have no market cap, so circulating supply then can't be implied.");
    const implied = mc / px;
    const rel = (implied - amount) / amount;
    const from = day === date ? `on ${fmtDate(date)}` : `on ${fmtDate(day)}, the first day after the ${fmtDate(date)} launch with a Coingecko market cap,`;
    return draft(Math.abs(rel) <= 0.05 ? "holds" : "cant_check", {
      headline: `${fmtCompact(implied)} implied on ${fmtDate(day)}`,
      said,
      shows: `Coingecko's market cap ÷ price ${from} implies ${fmt(implied)} ${T(ctx)} circulating (${(rel * 100).toFixed(1)}% vs stated).`,
      note: Math.abs(rel) > 0.05 ? "Launch-day market caps are often incomplete on aggregators, so a gap here is not ruled as a difference." : day !== date ? "Coingecko's /history has no market cap for launch day; the first daily point of /market_chart/range is used and dated." : undefined,
      tolerance: "5%",
      exhibits: [...ex, ...okEx(date === ctx.tgeDate ? { source: "filing", label: "Launch date stated in the filing", at: ctx.now.toISOString(), excerpt: date } : null)],
    });
  },
};

const S105: VerifierDef = {
  code: "S-105",
  version: 2,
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
    if (v.vestMonths && !v.tgeAmount && start) {
      // A bucket schedule with no launch amount: what the schedule itself says is unlocked by now,
      // against the wallet the filing declares for that bucket (it must still hold what is locked).
      const sup = (await ctx.fx.mint(ctx.meta.mint)).info?.supply ?? null;
      const tot = v.total ?? (v.percent && sup ? (sup * v.percent) / 100 : null);
      const months = monthsBetween(start, ctx.now.toISOString());
      if (tot && months > 0) {
        const cliff = v.cliffMonths ?? 0;
        const u1 = Math.min(1, Math.max(0, months - cliff) / v.vestMonths);
        const u2 = months >= cliff ? Math.min(1, months / v.vestMonths) : 0;
        const uLo = Math.min(u1, u2);
        const uHi = Math.max(u1, u2);
        const mustLock = tot * (1 - uHi);
        const sched = `${fmt(tot)} ${T(ctx)} over ${v.vestMonths} months${cliff ? ` after a ${cliff}-month cliff` : ""}, from ${fmtDate(start)}: ${months.toFixed(1)} months in, ${(uLo * 100).toFixed(0)}${uHi > uLo ? `–${(uHi * 100).toFixed(0)}` : ""}% unlocked (${fmt(tot * uLo)}${uHi > uLo ? `–${fmt(tot * uHi)}` : ""} ${T(ctx)}), so at least ${fmt(mustLock)} still locked.`;
        const qw = new Set(words(c.quote, ctx));
        const wc = ctx.claims.find((x) => x.type === "declared_wallet" && x.values.address && x.values.address !== ctx.meta.mint && words(x.values.role ?? "", ctx).some((w) => qw.has(w)));
        if (wc && mustLock > 0) {
          const h = await holdingOf(wc.values.address!, ctx);
          if (h.balance !== null) {
            const ok = h.balance >= mustLock * 0.95;
            return draft(ok ? "holds" : "cant_check", {
              headline: ok ? `${wc.values.role} holds ${fmtCompact(h.balance)} ≥ ${fmtCompact(mustLock)} still locked` : `${wc.values.role} holds ${fmtCompact(h.balance)} < ${fmtCompact(mustLock)} still locked`,
              said,
              shows: `${sched} The declared ${wc.values.role} ${short(wc.values.address!, 4)} holds ${fmt(h.balance)} ${T(ctx)} at slot ${fmtInt(h.slot)}.${ok ? "" : " It holds less than the schedule says is still locked; the tokens may sit in another wallet the filing does not tie to this schedule, so this is not ruled a difference."}`,
              exhibits: h.exhibits,
              slot: h.slot,
              tolerance: "balance ≥ the still-locked amount, − 5%",
              decidedBy: ["chain"],
            });
          }
        }
        return cant(`Schedule computes: ${(uLo * 100).toFixed(0)}${uHi > uLo ? `–${(uHi * 100).toFixed(0)}` : ""}% unlocked, ${fmtCompact(mustLock)} still locked`, said, [], `${sched} The filing names no wallet for this schedule, so nothing on chain or at Coingecko can be compared with it.`);
      }
    }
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
  tokenAccounts: string[];
}

export async function holdingOf(addr: string, ctx: VerifyCtx): Promise<Holding> {
  const a = await ctx.fx.account(addr);
  const ex: Exhibit[] = [a.exhibit];
  let holder = addr;
  let note: string | undefined;
  if (a.owner === TOKEN_PROGRAM || a.owner === TOKEN_2022_PROGRAM) {
    const ta = await ctx.fx.tokenAccount(addr);
    ex.push(ta.exhibit);
    if (ta.info?.mint === ctx.meta.mint) return { address: addr, holder: ta.info.owner, ownerProgram: a.owner, exists: true, balance: ta.info.amount, cgBalance: null, exhibits: ex, slot: ta.exhibit.slot, note: `The address is itself a token account, owned by ${short(ta.info.owner, 4)}.`, tokenAccounts: [addr] };
    return { address: addr, holder: addr, ownerProgram: a.owner, exists: true, balance: 0, cgBalance: null, exhibits: ex, note: "The address is a token account for a different mint.", tokenAccounts: [] };
  }
  if (a.owner === SQUADS_V4_PROGRAM) {
    holder = squadsVault(addr, 0);
    note = `The address is a Squads v4 multisig; its vault 0 is ${short(holder, 6)}.`;
  }
  const tb = await ctx.fx.tokenBalance(holder, ctx.meta.mint);
  ex.push(tb.exhibit);
  let cgb = await ctx.fx.cgBalances(holder);
  // The worker keeps Coingecko answers for hours to stay inside its credit share; a wallet that
  // moved since then would look like a disagreement between the sources. When the cached answer
  // and the chain differ, ask Coingecko again past the cache (one credit) before comparing.
  if (cgb.ok && cgb.exhibit.cached && tb.bal) {
    const first = (cgb.data?.data?.attributes?.balances ?? []).find((b: any) => b.address === ctx.meta.mint);
    const v = first ? Number(first.balance) : 0;
    if (Math.abs(v - tb.bal.total) > Math.max(1, tb.bal.total * 0.01)) {
      const again = await ctx.fx.cgBalancesFresh(holder);
      if (again.ok) cgb = again;
    }
  }
  let cgBalance: number | null = null;
  if (cgb.ok) {
    const row = (cgb.data?.data?.attributes?.balances ?? []).find((b: any) => b.address === ctx.meta.mint);
    cgBalance = row ? Number(row.balance) : 0;
    ex.push(cgb.exhibit);
  }
  return { address: addr, holder, ownerProgram: a.owner, exists: a.exists, balance: tb.bal ? tb.bal.total : null, cgBalance, exhibits: ex, slot: tb.bal?.slot, note, tokenAccounts: (tb.bal?.accounts ?? []).map((x) => x.pubkey) };
}

function agreeNote(h: Holding, ctx: VerifyCtx): string {
  if (h.cgBalance === null || h.balance === null) return "";
  const d = Math.abs(h.cgBalance - h.balance);
  return d <= Math.max(1e-6, h.balance * 1e-6) ? " Coingecko's wallet balance agrees." : ` Coingecko's wallet balance shows ${fmt(h.cgBalance)} (indexing lag possible).`;
}

/** Every wallet the filing declares, keyed by the owner that actually holds tokens (vaults resolved). */
export async function declaredOwners(ctx: VerifyCtx): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const c of ctx.claims) {
    if (!(c.type === "declared_wallet" || c.type === "declared_address" || c.type === "wallet_lock") || !c.values.address) continue;
    if (c.values.address === ctx.meta.mint) continue;
    const role = c.values.role ?? c.subject ?? "declared wallet";
    out.set(c.values.address, role);
    const a = await ctx.fx.account(c.values.address);
    if (a.owner === SQUADS_V4_PROGRAM) out.set(squadsVault(c.values.address, 0), role);
    if (a.owner === TOKEN_PROGRAM || a.owner === TOKEN_2022_PROGRAM) {
      const ta = await ctx.fx.tokenAccount(c.values.address);
      if (ta.info?.owner) out.set(ta.info.owner, role);
    }
  }
  return out;
}

/** A balance too small to count as holding the role: under 0.01% of supply and under $1,000. */
export function isNegligible(balance: number, supply: number | null | undefined, priceUsd: number | null): boolean {
  if (balance <= 0) return true;
  const tiny = supply ? balance < supply * 1e-4 : false;
  if (!tiny) return false;
  return priceUsd ? balance * priceUsd < 1000 : true;
}

const STOP = new Set(["wallet", "wallets", "cold", "hot", "the", "and", "for", "token", "tokens", "address", "account", "main", "of", "multisig", "vault", "allocation", "fund", "funds", "holdings", "operational", "operations", "tge"]);
function words(s: string, ctx: VerifyCtx): string[] {
  const drop = new Set([ctx.meta.issuer.toLowerCase(), ctx.meta.ticker.toLowerCase()]);
  return (s.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((w) => !STOP.has(w) && !drop.has(w)).map((w) => w.replace(/s$/, ""));
}

/** Allocation rows of the filing whose label shares a word with `role`. */
function bucketsFor(role: string, ctx: VerifyCtx): (AllocationRow & { claimId: string })[] {
  const want = new Set(words(role, ctx));
  if (!want.size) return [];
  const out: (AllocationRow & { claimId: string })[] = [];
  for (const c of ctx.claims)
    if (c.type === "allocation_table")
      for (const r of c.values.rows ?? []) if (words(r.label, ctx).some((w) => want.has(w))) out.push({ ...r, claimId: c.id });
  // Without a table row, a bucket the filing sizes in prose ("1.4B left for Team", a vesting
  // schedule's total) counts too, once per amount.
  if (!out.length)
    for (const c of ctx.claims) {
      const amt = c.type === "burn" || c.type === "unlock_schedule" || c.type === "vesting_progress" ? c.values.total ?? c.values.grant ?? null : null;
      if (!amt || out.some((o) => o.amount === amt)) continue;
      const hit = words(c.quote, ctx).find((w) => want.has(w));
      if (hit) out.push({ label: `${hit[0].toUpperCase()}${hit.slice(1)}`, amount: amt, claimId: c.id });
    }
  return out;
}

/**
 * Token movements of a holder, with balances rebuilt two ways: backwards from today's balance and
 * forwards from zero. When the two don't meet (a transaction missing, or a balance the chain
 * recorded that the rebuild doesn't reach), the history is marked incomplete and no peak or
 * ranking is printed. Burns are told apart from transfers. Counterparties that are declared
 * wallets of the same filing are named, so a move between two declared wallets reads as internal.
 */
export async function walletStory(h: Holding, ctx: VerifyCtx, supply: number | null) {
  const hist = await ctx.fx.history(h.holder, ctx.meta.mint, h.tokenAccounts);
  const declared = await declaredOwners(ctx);
  const moves = hist.moves;
  const missing: string[] = (hist as any).missing ?? [];
  // backwards from the current balance (works even when old history is capped)
  const after: number[] = new Array(moves.length);
  let bal = h.balance ?? 0;
  for (let i = moves.length - 1; i >= 0; i--) {
    after[i] = bal;
    bal -= moves[i].change;
  }
  const startBal = bal; // the balance before the first movement read
  const scale = Math.max(1, h.balance ?? 0, ...moves.map((m) => Math.abs(m.change)));
  const eps = Math.max(1e-6, scale * 1e-9);
  const issues: string[] = [];
  if (missing.length) issues.push(`${missing.length} transaction${missing.length === 1 ? "" : "s"} could not be read from the RPC`);
  // forwards from zero: only when the whole history was read
  if (!hist.capped && moves.length && Math.abs(startBal) > eps)
    issues.push(`rebuilt forwards from zero the history ends at ${fmt(moves.reduce((s, m) => s + m.change, 0))}, not today's ${fmt(h.balance ?? 0)}`);
  // each balance the chain recorded, where the wallet has one token account
  if (h.tokenAccounts.length === 1)
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      if (typeof m.absAfter === "number" && m.accountsTouched?.length === 1 && Math.abs(m.absAfter - after[i]) > eps) {
        issues.push(`after tx ${short(m.tx, 6)} the chain recorded ${fmt(m.absAfter)}, the rebuild gives ${fmt(after[i])}`);
        break;
      }
    }
  const incomplete = issues.length > 0;
  for (const m of moves)
    if (m.kind === "burn") {
      ctx.foundBurns ??= new Map();
      ctx.foundBurns.set(m.tx, { tx: m.tx, at: m.at, amount: -m.change, holder: h.holder, role: declared.get(h.holder) ?? declared.get(h.address) ?? null });
    }
  const rows: TimelineRow[] = moves.map((m, i) => ({
    at: m.at,
    tx: m.tx,
    change: m.change,
    balanceAfter: Math.max(0, after[i]),
    counterparty: m.counterparty,
    counterpartyDeclared: m.kind !== "burn" && m.counterparty && m.counterparty !== h.holder ? declared.get(m.counterparty) ?? null : null,
    ...(m.counterpartyAccount ? { counterpartyAccount: m.counterpartyAccount } : {}),
    ...(m.kind === "burn" ? { kind: "burn" as const } : {}),
    ...(m.via ? { via: m.via } : {}),
  }));
  let peakI = -1;
  rows.forEach((r, i) => {
    if (peakI < 0 || r.balanceAfter > rows[peakI].balanceAfter) peakI = i;
  });
  const neg = (x: number) => isNegligible(x, supply, ctx.priceUsd);
  let emptiedI = -1;
  for (let i = 0; i < rows.length; i++) {
    const before = i === 0 ? startBal : rows[i - 1].balanceAfter;
    if (!neg(before) && neg(rows[i].balanceAfter)) emptiedI = i;
  }
  const since = rows.slice(peakI + 1).filter((r) => r.change < 0);
  const outTotal = since.reduce((x, r) => x - r.change, 0);
  const outDeclared = since.filter((r) => r.counterpartyDeclared).reduce((x, r) => x - r.change, 0);
  const largest = [...since].sort((a, b) => a.change - b.change).slice(0, 3);
  // the balance at the end of the filing date (null when the history can't say)
  const filed = ctx.meta.filedDate;
  let balAtFiling: number | null = null;
  if (!incomplete) {
    const lastBefore = [...rows].reverse().find((r) => r.at.slice(0, 10) <= filed);
    if (lastBefore) balAtFiling = lastBefore.balanceAfter;
    else if (!hist.capped) balAtFiling = Math.max(0, startBal);
  }
  return {
    rows,
    peak: !incomplete && peakI >= 0 ? rows[peakI] : null,
    emptied: emptiedI >= 0 ? rows[emptiedI] : null,
    largest: incomplete ? [] : largest,
    outTotal,
    outDeclared,
    capped: hist.capped,
    incomplete,
    issues,
    balAtFiling,
    total: hist.total,
    exhibits: hist.exhibits,
    /** The number of signature-list reads that succeeded (status 200). */
    sigReads: hist.exhibits.filter((e) => /getSignaturesForAddress/.test(e.method ?? "") && (e.status === undefined || e.status === 200)).length,
  };
}
/**
 * May an empty or quiet history be read as "no movements"? Only when every read completed: not
 * capped, not incomplete, and at least one signature list was actually read. A failed read (a 429,
 * an empty body) or a capped walk is never a negative fact.
 */
export const historyComplete = (st: { capped: boolean; incomplete: boolean; sigReads: number; exhibits: Exhibit[] }) => !st.capped && !st.incomplete && st.exhibits.length > 0 && st.sigReads > 0;
type Story = Awaited<ReturnType<typeof walletStory>>;

/** A Coingecko transfers row with no receiver is a burn (the endpoint returns `to_address: ""`). */
export const isCgBurn = (x: any) => x?.direction === "out" && (!x.to_address || x.to_address === "11111111111111111111111111111111");

/** Coingecko: outgoing transfers of this token since the filing date, priced in USD; burns apart. */
async function movedSinceFiling(h: Holding, ctx: VerifyCtx) {
  if (ctx.fx.opts.noCg) return { moved: null, exhibits: [] as Exhibit[], text: "" };
  const today = ctx.now.toISOString().slice(0, 10);
  const t = await ctx.fx.cgTransfersAll(h.holder, { token: ctx.meta.mint, direction: "out", from: ctx.meta.filedDate, to: today });
  if (!t.ok && !t.rows.length) return { moved: null, exhibits: t.exhibits.slice(0, 1), text: "" };
  const declared = await declaredOwners(ctx);
  // A row with no receiver is a burn: counted apart, never priced as tokens that moved.
  const all = t.rows.filter((x: any) => x.direction === "out");
  const burns = all.filter(isCgBurn);
  const out = all.filter((x: any) => !isCgBurn(x));
  const tokens = out.reduce((s: number, x: any) => s + Number(x.amount), 0);
  const burnedTokens = burns.reduce((s: number, x: any) => s + Number(x.amount), 0);
  const toDeclared = out.filter((x: any) => declared.has(x.to_address)).reduce((s: number, x: any) => s + Number(x.amount), 0);
  const moved = { since: ctx.meta.filedDate, transfers: out.length, tokens, usd: usd(tokens, ctx), toDeclared, burned: burnedTokens, capped: t.capped };
  const exhibits = t.exhibits.slice(0, 3).map((e) => ({ ...e, label: `Coingecko transfers out since the filing (${t.windows} window${t.windows === 1 ? "" : "s"} of ≤ 30 days, ${t.pages} page${t.pages === 1 ? "" : "s"})` }));
  const scope = t.capped ? ` in the ${(t as any).windowsRead ?? 0} of ${t.windows} monthly windows read in full (the page budget stopped the rest)` : "";
  const lastBurn = [...burns].sort((a: any, b: any) => (a.block_timestamp < b.block_timestamp ? 1 : -1))[0];
  const burnText = burns.length ? ` ${fmt(burnedTokens)} ${T(ctx)} ${burns.length === 1 ? `was burned on ${fmtDate(lastBurn.block_timestamp)}` : `was burned in ${burns.length} burns, the last on ${fmtDate(lastBurn.block_timestamp)}`} (Coingecko lists a burn as an outgoing row with no receiver).` : "";
  const text =
    (out.length
      ? ` Since the filing date, Coingecko lists ${t.capped ? "at least " : ""}${out.length} outgoing transfer${out.length === 1 ? "" : "s"} of ${fmt(tokens)} ${T(ctx)}${scope}${moved.usd ? ` (about ${fmtUsd(moved.usd)} at today's price)` : ""}${toDeclared ? `, ${fmt(toDeclared)} of it to other declared wallets` : ""}.`
      : t.capped
        ? ` Coingecko lists no outgoing ${T(ctx)} transfers${scope}; the windows not read in full are not counted as quiet.`
        : ` Coingecko lists no outgoing ${T(ctx)} transfers since the filing date.`) + burnText;
  return { moved, exhibits, text };
}

/** One outflow in plain words. A burn never names a receiver: nobody received the tokens. */
export function outWords(r: TimelineRow, ticker?: string): string {
  const amt = `${fmt(-r.change)}${ticker ? " " + ticker : ""}`;
  if (r.kind === "burn") return `${amt} burned on ${fmtDate(r.at)}`;
  const to = r.counterparty ? short(r.counterparty, 4) : "an account the transaction doesn't attribute to an owner";
  const what = r.counterpartyDeclared ? ` (declared: ${r.counterpartyDeclared})` : r.counterpartyName ? ` (${r.counterpartyName})` : "";
  return `${amt} to ${to}${what} on ${fmtDate(r.at)}${r.via && /Streamflow/.test(r.via) ? ` (${r.via})` : ""}`;
}
/** One inflow in plain words. */
export function inWords(r: TimelineRow, ticker?: string): string {
  const amt = `${fmt(r.change)}${ticker ? " " + ticker : ""}`;
  const from = r.counterparty ? short(r.counterparty, 4) : "an account the transaction doesn't attribute to an owner";
  const what = r.counterpartyDeclared ? ` (declared: ${r.counterpartyDeclared})` : r.counterpartyName ? ` (${r.counterpartyName})` : " (not declared in this filing)";
  return `${amt} from ${from}${what} on ${fmtDate(r.at)}`;
}

/**
 * Name the counterparties of the largest rows by what they are: a program account is named by
 * its program (claim distributor, Magna, Streamflow, Jupiter Lock), never called a wallet.
 */
async function nameRows(rows: TimelineRow[], ctx: VerifyCtx, max = 6) {
  const pick = [...rows].filter((r) => r.kind !== "burn" && r.counterparty && !r.counterpartyDeclared).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const seen = new Map<string, Awaited<ReturnType<typeof classify>>>();
  for (const r of pick) {
    if (!seen.has(r.counterparty!)) {
      if (seen.size >= max) continue;
      seen.set(r.counterparty!, await classify(ctx.fx, r.counterparty!, r.counterpartyAccount));
    }
    const c = seen.get(r.counterparty!)!;
    if (c.kind === "program") {
      r.counterpartyName = c.name;
      r.counterpartyProgram = c.program;
    } else if (c.program) r.counterpartyName = c.name; // a Squads multisig: a wallet, named as such
  }
  return seen;
}
const isProgramRow = (r: TimelineRow) => !!r.counterpartyProgram;
const isUndeclaredWallet = (r: TimelineRow) => r.kind !== "burn" && !r.counterpartyDeclared && !r.counterpartyProgram && !!r.counterparty;

/** Why a move across roles is asked about, worded as a question. */
function crossingQuestion(fromRole: string, toRole: string, rows: TimelineRow[], ctx: VerifyCtx): string {
  const sum = rows.reduce((s, r) => s + Math.abs(r.change), 0);
  const dates = [...new Set(rows.map((r) => fmtDate(r.at)))];
  return `Why did ${fmt(sum)} ${T(ctx)} move from the ${fromRole} (${CLASS_WORD[roleClass(fromRole)]}) to the ${toRole} (${CLASS_WORD[roleClass(toRole)]}) on ${dates.slice(0, 3).join(", ")}${dates.length > 3 ? " and later" : ""}?`;
}
/** "699.99M burned on 23 Sep 2026", or for several burns the date of the last: "… by 23 Sep 2026 (2 burns)". */
function burnPhrase(burns: { amount: number; at: string }[]): string {
  const sum = burns.reduce((x, b) => x + b.amount, 0);
  const last = [...burns].sort((a, b) => (a.at < b.at ? -1 : 1))[burns.length - 1];
  return burns.length === 1 ? `${fmtCompact(sum)} burned on ${fmtDate(last.at)}` : `${fmtCompact(sum)} burned by ${fmtDate(last.at)} (${burns.length} burns)`;
}

/**
 * At most three outflows for a headline, in date order: outflows to undeclared wallets first
 * (largest), then the one that emptied the wallet, then the largest to declared wallets.
 */
function headlineRows(outs: TimelineRow[], fromRole?: string): TimelineRow[] {
  // newsworthy first: burns, then outflows to wallets the filing doesn't declare, then moves
  // across roles, then program accounts, then the rest; at most three, largest first in each
  const rank = (r: TimelineRow) => (r.kind === "burn" ? 0 : isUndeclaredWallet(r) ? 1 : r.counterpartyDeclared && fromRole && crossesRoles(fromRole, r.counterpartyDeclared) ? 2 : isProgramRow(r) ? 3 : 4);
  return [...outs].sort((a, b) => rank(a) - rank(b) || a.change - b.change).slice(0, 3);
}

/** The same, short, for a headline. */
function outShort(r: TimelineRow): string {
  const d = fmtDate(r.at);
  if (r.kind === "burn") return `${fmtCompact(-r.change)} burned ${d}`;
  if (r.counterpartyDeclared) return `${fmtCompact(-r.change)} to declared ${r.counterpartyDeclared} ${d}`;
  if (r.counterpartyProgram) return `${fmtCompact(-r.change)} to ${shortName(r)} ${d}`;
  return `${fmtCompact(-r.change)} to an undeclared wallet ${d}`;
}
const shortName = (r: TimelineRow) => (r.counterpartyName ?? "a program account").replace(/\s*\(.*\)$/, "");
/** Parts joined until the headline would pass `max` characters. */
function fitHeadline(head: string, parts: string[], max = 96): string {
  let out = head;
  for (const p of parts) {
    const next = out ? `${out}; ${p}` : p;
    if (next.length > max && out) break;
    out = next;
  }
  return out;
}

/**
 * Follow tokens moved to other declared wallets: do the destinations still hold them? If not,
 * what happened there after the move (burned, moved on to another declared wallet, or out)?
 */
async function followDestinations(moved: TimelineRow[], ctx: VerifyCtx, supply: number | null) {
  const exhibits: Exhibit[] = [];
  const byDest = new Map<string, { amount: number; at: string; role: string }>();
  for (const r of moved) {
    const d = byDest.get(r.counterparty!) ?? { amount: 0, at: r.at, role: r.counterpartyDeclared! };
    d.amount += -r.change;
    if (r.at < d.at) d.at = r.at;
    byDest.set(r.counterparty!, d);
  }
  let heldNow = 0;
  let movedSum = 0;
  const notes: string[] = [];
  const fates: { dest: string; role: string; row: TimelineRow }[] = [];
  for (const [dest, d] of byDest) {
    movedSum += d.amount;
    const tb = await ctx.fx.tokenBalance(dest, ctx.meta.mint);
    exhibits.push(tb.exhibit);
    const now = tb.bal?.total ?? 0;
    heldNow += Math.min(now, d.amount);
    notes.push(`${short(dest, 4)} holds ${fmt(now)} ${T(ctx)} now`);
    if (now >= d.amount * 0.95) continue;
    // where did it go from there?
    const dh = await holdingOf(dest, ctx);
    const st = await walletStory(dh, ctx, supply);
    exhibits.push(...st.exhibits.slice(-1));
    const later = st.rows.filter((r) => r.change < 0 && r.at >= d.at && -r.change >= d.amount * 0.01).sort((a, b) => a.change - b.change);
    for (const r of later.slice(0, 2)) fates.push({ dest, role: d.role, row: r });
  }
  const holds = movedSum > 0 && heldNow >= movedSum * 0.95;
  return { holds, heldNow, movedSum, notes, fates, exhibits };
}

/** A declared address with no account now: read its history before calling it missing. */
async function closedAddress(addr: string, role: string, said: string, h: Holding, ctx: VerifyCtx, supply: number | null): Promise<Draft> {
  const net = ctx.meta.cluster === "devnet" ? "devnet" : "mainnet";
  const sg = await ctx.fx.allSignatures(addr);
  const ex: Exhibit[] = [...h.exhibits, sg.exhibit];
  // an empty list from a failed read is not "no history": only a completed read of an empty list is
  if (!sg.sigs.length && (!sg.complete || !sg.exhibit || (sg.exhibit.status !== undefined && sg.exhibit.status !== 200)))
    return cant("Can't check (read failed)", said, ex, `There is no account at ${short(addr, 6)} on Solana ${net}, but the address's transaction history could not be read, so whether it ever existed is not ruled. The next run reads it again.`);
  if (!sg.sigs.length)
    return draft("differs", { headline: "No account at this address", said, shows: `There is no account at ${short(addr, 6)} on Solana ${net}, and the address has no transaction history: nothing was ever recorded there.`, exhibits: ex });
  const ok = sg.sigs.filter((s) => !s.err);
  const firstSig = ok[0] ?? sg.sigs[0];
  const lastSig = ok[ok.length - 1] ?? sg.sigs[sg.sigs.length - 1];
  const first = await ctx.fx.tx(firstSig.signature);
  const last = await ctx.fx.tx(lastSig.signature);
  ex.push({ ...first.exhibit, label: "First transaction of the address" }, { ...last.exhibit, label: "Last transaction of the address" });
  const at = (s: { blockTime: number | null }) => new Date((s.blockTime ?? 0) * 1000).toISOString();
  const fb = accountBalanceIn(first.tx, addr) ?? accountBalanceIn(last.tx, addr);
  const span = `${fmtInt(sg.sigs.length)} transaction${sg.sigs.length === 1 ? "" : "s"}${sg.complete ? "" : " or more"} from ${fmtDate(at(firstSig))} to ${fmtDate(at(lastSig))}`;
  if (!fb || fb.mint !== ctx.meta.mint)
    return cant("No account now; it has history", said, ex, `There is no account at ${short(addr, 6)} on Solana ${net} now, but the address has ${span}, so it existed and was closed or emptied of SOL. ${fb ? `It was a token account for another mint (${short(fb.mint, 4)}).` : `It held no ${T(ctx)} in an account Sworn can see.`} A closed account is not a missing one, so this is not ruled a difference.`);
  // balance on the filing date: the last transaction on or before that day
  const filedEnd = Date.parse(ctx.meta.filedDate + "T23:59:59Z") / 1000;
  const beforeFiling = ok.filter((s) => (s.blockTime ?? 0) <= filedEnd);
  let balAtFiling = 0;
  let filingTx: string | null = null;
  if (beforeFiling.length) {
    const s = beforeFiling[beforeFiling.length - 1];
    const t = await ctx.fx.tx(s.signature);
    const b = accountBalanceIn(t.tx, addr);
    if (b) {
      balAtFiling = b.post;
      filingTx = s.signature;
      ex.push({ ...t.exhibit, label: `Last transaction on or before the filing date (${fmtDate(at(s))}): balance after it` });
    }
  }
  const closes = closedIn(last.tx).some((c) => c.account === addr);
  const closedAt = at(lastSig);
  const remaining = accountBalanceIn(last.tx, addr)?.pre ?? 0;
  const to = receiversIn(last.tx, ctx.meta.mint, [fb.owner])[0];
  const declared = await declaredOwners(ctx);
  const toRole = to ? declared.get(to.owner) : undefined;
  const createOp = streamflowOps(first.tx).find((o) => o.op === "Create");
  const sched = decodeStreamflowCreate(createOp?.data ?? null);
  const lastOps = streamflowOps(last.tx).map((o) => o.op);
  const cancelled = lastOps.includes("Cancel");
  const stream = !!createOp || lastOps.length > 0;
  const dec = (await ctx.fx.mint(ctx.meta.mint)).info?.decimals ?? 0;
  const ui = (raw: number) => raw / 10 ** dec;
  const iso = (sec: number) => new Date(sec * 1000).toISOString();
  const schedText = sched
    ? ` The contract's Create instruction sets ${fmt(ui(sched.perPeriod))} ${T(ctx)} every ${sched.period === 86400 ? "day" : fmtInt(sched.period) + " s"} from ${fmtDate(iso(Math.max(sched.start, sched.cliff)))}, for ${fmt(ui(sched.deposited))} ${T(ctx)} in all, fully vested on ${fmtDate(iso(sched.end))}${sched.cancelableBySender ? "; the sender may cancel it" : ""}.`
    : "";
  const progress = sched && cancelled ? ` It ended ${monthsBetween(iso(Math.max(sched.start, sched.cliff)), closedAt).toFixed(0)} months into a ${monthsBetween(iso(Math.max(sched.start, sched.cliff)), iso(sched.end)).toFixed(0)}-month schedule.` : "";
  const what = stream ? `a ${T(ctx)} escrow token account of a Streamflow vesting contract` : `a ${T(ctx)} token account`;
  const createdText = `It was ${what}, created on ${fmtDate(at(firstSig))} (tx ${short(firstSig.signature, 6)})${fb.post ? ` with ${fmt(accountBalanceIn(first.tx, addr)?.post ?? fb.post)} ${T(ctx)}` : ""}.`;
  const filingText = beforeFiling.length ? ` On the filing date, ${fmtDate(ctx.meta.filedDate)}, it held ${fmt(balAtFiling)} ${T(ctx)}${filingTx ? ` (balance after tx ${short(filingTx, 6)})` : ""}.` : ` It was created after the filing date of ${fmtDate(ctx.meta.filedDate)}.`;
  const endText = ` On ${fmtDate(closedAt)} ${cancelled ? "the contract was cancelled (Streamflow Cancel) and " : ""}${closes ? "the account was closed" : "its last transaction ran"} (tx ${short(lastSig.signature, 6)})${remaining ? `; the remaining ${fmt(remaining)} ${T(ctx)} went to ${to ? short(to.owner, 4) : "another account"}${toRole ? ` (declared: ${toRole})` : ""}` : ""}.`;
  const shows = `There is no account at ${short(addr, 6)} on Solana ${net} now, but the address has ${span}. ${createdText}${schedText}${filingText}${endText}${progress}`;
  for (const e of ex) if (e.method === "getTransaction" && !e.explorer) e.explorer = explorer.tx(e === ex[ex.length - 1] ? lastSig.signature : firstSig.signature);
  const live = !isNegligible(balAtFiling, supply, ctx.priceUsd);
  const tl: TimelineRow[] = [
    { at: at(firstSig), tx: firstSig.signature, change: accountBalanceIn(first.tx, addr)?.post ?? 0, balanceAfter: accountBalanceIn(first.tx, addr)?.post ?? 0, counterparty: null, ...(createOp ? { via: "Streamflow Create" } : {}) },
    ...(filingTx ? [{ at: at(beforeFiling[beforeFiling.length - 1]), tx: filingTx, change: 0, balanceAfter: balAtFiling, counterparty: null }] : []),
    { at: closedAt, tx: lastSig.signature, change: -remaining, balanceAfter: 0, counterparty: to?.owner ?? null, counterpartyDeclared: toRole ?? null, ...(cancelled ? { via: "Streamflow Cancel" } : {}) },
  ];
  const note = "A closed account is not a missing one: the address's own history is read before any ruling.";
  // What kind of lock was it? A stream from a wallet to itself, or one its sender may cancel when
  // the sender is the issuer's own declared wallet, is revocable by the issuer: not a lock in the
  // sense a listing team reads "locked".
  const parties = streamflowParties(createOp);
  const lockWords = /\block/i.test(`${role} ${said}`);
  if (sched && parties && lockWords && (parties.sender === parties.recipient || (sched.cancelableBySender && declared.has(parties.sender)))) {
    const self = parties.sender === parties.recipient;
    let after = "";
    if (cancelled && to && remaining) {
      const f = await followDestinations([{ at: closedAt, tx: lastSig.signature, change: -remaining, balanceAfter: 0, counterparty: to.owner, counterpartyDeclared: toRole ?? "the sender" }], ctx, supply);
      ex.push(...f.exhibits.slice(0, 2));
      const fate = f.fates.find((x) => x.row.kind === "burn") ?? f.fates[0];
      if (fate) after = ` From there, ${fate.row.kind === "burn" ? `${fmt(-fate.row.change)} ${T(ctx)} was burned on ${fmtDate(fate.row.at)} (tx ${short(fate.row.tx, 6)})` : outWords(fate.row, T(ctx))}.`;
    }
    const partiesText = ` The contract's sender is ${short(parties.sender, 4)}${declared.get(parties.sender) ? ` (declared: ${declared.get(parties.sender)})` : ""} and its recipient is ${self ? "the same wallet" : short(parties.recipient, 4)}; its Create instruction sets cancelable by sender to ${sched.cancelableBySender ? "yes" : "no"}.`;
    return {
      verdict: "differs",
      explanationRequested: true,
      headline: fitHeadline(`Lock revocable by the issuer: ${self ? "a Streamflow stream to itself" : "a Streamflow stream its sender may cancel"}`, cancelled ? [`cancelled ${fmtDate(closedAt)}`] : []),
      said,
      shows: `${shows}${partiesText} The filing calls this reserve locked, but the issuer could end the stream at any time${cancelled ? `, and did on ${fmtDate(closedAt)}${remaining ? `, returning ${fmt(remaining)} ${T(ctx)}` : ""}` : ""}.${after} Explanation requested: was the reserve meant to be locked in a way its holder could not undo, and did holders know the lock could be cancelled?`,
      note: `${note} A lock its own holder can cancel is reported as revocable by the issuer; that is a reading of the contract's terms, not a claim that anything was done wrong.`,
      tolerance: "a lock must not be revocable by the party it binds",
      exhibits: ex,
      timeline: tl,
      slot: lastSig.slot,
    };
  }
  if (closedAt.slice(0, 10) > ctx.meta.filedDate && live)
    return {
      verdict: "changed",
      explanationRequested: false,
      headline: cancelled ? `Lock ended early: Streamflow contract cancelled ${fmtDate(closedAt)}${remaining ? `, ${fmtCompact(remaining)} returned${toRole ? ` to declared ${toRole}` : ""}` : ""}` : `Account closed ${fmtDate(closedAt)}, after filing${remaining ? `; ${fmtCompact(remaining)} moved out` : ""}`,
      said,
      shows,
      note,
      exhibits: ex,
      timeline: tl,
      slot: lastSig.slot,
    };
  return draft("differs", {
    headline: closedAt.slice(0, 10) <= ctx.meta.filedDate ? `Account closed ${fmtDate(closedAt)}, before filing` : `Empty on the filing date; closed ${fmtDate(closedAt)}`,
    said,
    shows,
    note,
    exhibits: ex,
    timeline: tl,
    slot: lastSig.slot,
  });
}

const sameRole = (a: string, b: string) => {
  const x = a.toLowerCase().trim();
  const y = b.toLowerCase().trim();
  return x === y || x.includes(y) || y.includes(x);
};
const monthYear = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const rowKey = (r: TimelineRow) => `${r.tx}:${r.kind ?? (r.change < 0 ? "out" : "in")}`;
const uniqRows = (rows: TimelineRow[]) => [...new Map(rows.map((r) => [rowKey(r), r])).values()].sort((a, b) => (a.at < b.at ? -1 : 1));

/** Group rows by the declared role at the other end. */
function byRole(rows: TimelineRow[]): Map<string, TimelineRow[]> {
  const m = new Map<string, TimelineRow[]>();
  for (const r of rows) if (r.counterpartyDeclared) m.set(r.counterpartyDeclared, [...(m.get(r.counterpartyDeclared) ?? []), r]);
  return m;
}

const W201: VerifierDef = {
  code: "W-201",
  version: 6,
  family: "Wallets",
  title: "Declared wallet holds the token",
  rule: "A wallet the filing labels as holding this token must hold a balance that counts: above 0.01% of supply or $1,000 (or the stated amount ± 5%, and no more than the allocation bucket its label names). Every declared wallet's balance is rebuilt on the filing date from its own history (closed token accounts included) and compared with today: a change of more than a quarter for a team, investor, treasury or reserve wallet (more than half for any other role), tokens that left for wallets the filing does not declare worth more than a fifth of the filing-date balance, a move from a community, DAO or treasury wallet into a team or investor wallet, or a date the filing itself gives (\"we expect this wallet to be empty by July 2025\") that has passed while the wallet still holds tokens, makes it Changed since filing; the last two ask the issuer a question. An empty or near-empty wallet is dated by its own history, rebuilt backwards from today and forwards from zero; if the two don't meet, the history is incomplete and no peak is printed. A burn is a burn, never a transfer. An account of a program (a claim distributor, Magna, Streamflow, Jupiter Lock) is named by its program, never called a wallet. Tokens moved to another wallet of the same role hold only while that wallet still holds them; otherwise the ruling follows them. A wallet empty on the filing date is Differs; one emptied later is Changed since filing, and its headline cites only events after the filing date, burns first. An address with no account is read through its own transaction history first: a closed account is not a missing one. Coingecko lists every outgoing transfer since the filing, priced in USD, with burns counted apart.",
  tolerance: "> 0.01% of supply or $1,000; stated amount ± 5%; ± 25% of the filing-date balance for team, investor, treasury and reserve wallets, ± 50% for others (and at least 0.1% of supply); no more than 20% of it sent to undeclared wallets",
  sources: ["RPC getAccountInfo(address)", "RPC getTokenAccountsByOwner(address, {mint})", "RPC getSignaturesForAddress (every page; the holder's own signatures for closed token accounts) + getTransaction (history, burns, Streamflow instructions)", "GET /onchain/wallets/{address}/balances?networks=solana", "GET /onchain/networks/solana/wallets/{address}/transfers?token={mint}&direction=out (30-day windows, cursor)"],
  async run(c, ctx) {
    const addr = c.values.address!;
    const role = c.values.role ?? c.subject ?? "Declared wallet";
    const said = `${role} ${short(addr, 4)}${c.values.controller ? " (" + c.values.controller + ")" : ""} holds ${T(ctx)} for this role.`;
    const h = await holdingOf(addr, ctx);
    const m = await ctx.fx.mint(ctx.meta.mint);
    const supply = m.info?.supply ?? null;
    if (!h.exists && h.ownerProgram === null && (h.balance ?? 0) === 0 && !h.tokenAccounts.length) return closedAddress(addr, role, said, h, ctx, supply);
    if (h.balance === null) return cant("Balance not readable now", said, h.exhibits);
    const pct = supply ? (h.balance / supply) * 100 : null;
    const base = { exhibits: h.exhibits, slot: h.slot, note: h.note };
    const filed = ctx.meta.filedDate;
    const today = ctx.now.toISOString().slice(0, 10);
    const isAfter = (r: TimelineRow) => r.at.slice(0, 10) > filed;
    const neg = (x: number) => isNegligible(x, supply, ctx.priceUsd);
    const roles = ctx.claims.map((x) => x.values.role ?? x.subject ?? "").filter((x) => x.length > 3);
    const commit = datedCommitments(ctx.text ?? "", roles).find((x) => sameRole(x.role, role)) ?? null;

    if (!neg(h.balance)) {
      const mv = await movedSinceFiling(h, ctx);
      const st = await walletStory(h, ctx, supply);
      const withMoved = { ...base, exhibits: [...h.exhibits, ...mv.exhibits, ...st.exhibits], moved: mv.moved };
      // The filing-date balance. A history that read zero balance changes proves a flat balance only when the read was
      // complete and Coingecko lists no outflow: otherwise "+0.0% since" would be an invented baseline (v6).
      let bal0 = st.balAtFiling;
      let baseNote = "";
      let baseFromCg = false;
      const cgOutAll = mv.moved ? mv.moved.tokens + mv.moved.burned : 0;
      if (bal0 !== null && st.rows.length === 0 && (!historyComplete(st) || !neg(cgOutAll))) {
        bal0 = null;
        baseNote = !neg(cgOutAll) ? ` The chain history read gave no balance changes, although Coingecko lists ${fmt(cgOutAll)} ${T(ctx)} sent out since the filing, so the history is not trusted as a baseline.` : ` The chain history read gave no balance changes and could not be shown complete, so it is not trusted as a baseline.`;
      }
      // No chain baseline: rebuild it from Coingecko's transfers, balance now + sent − received, when both lists are complete.
      if (bal0 === null && mv.moved && !mv.moved.capped) {
        const tin = await ctx.fx.cgTransfersAll(h.holder, { token: ctx.meta.mint, direction: "in", from: filed, to: today });
        if (tin.ok && !tin.capped) {
          const inTok = tin.rows.filter((x: any) => x.direction === "in").reduce((a: number, x: any) => a + Number(x.amount), 0);
          const est = h.balance + cgOutAll - inTok;
          if (est >= 0 && Number.isFinite(est)) {
            bal0 = est;
            baseFromCg = true;
            withMoved.exhibits = [...withMoved.exhibits, ...tin.exhibits.slice(0, 1).map((e) => ({ ...e, label: "Coingecko transfers in since the filing" }))];
          }
        }
      }
      const ins = st.rows.filter((r) => isAfter(r) && r.change > 0);
      const outsAfter = st.rows.filter((r) => isAfter(r) && r.change < 0);
      await nameRows([...ins, ...outsAfter], ctx);
      const crossIn = ins.filter((r) => r.counterpartyDeclared && crossesRoles(r.counterpartyDeclared, role) && !neg(r.change));
      const delta = bal0 !== null ? h.balance - bal0 : null;
      // Team, investor, treasury and reserve wallets are held to a quarter; other roles to half.
      const tight = roleClass(role) === "insider" || roleClass(role) === "treasury";
      const bigMove = delta !== null && !neg(Math.abs(delta)) && Math.abs(delta) >= (supply ? supply * 0.001 : 0) && (bal0! <= 0 || Math.abs(delta) / bal0! > (tight ? 0.25 : 0.5));
      // Tokens that left for wallets the filing does not declare (not burns, not program accounts).
      const undeclaredOut = outsAfter.filter(isUndeclaredWallet).reduce((s, r) => s - r.change, 0);
      const leaked = bal0 !== null && bal0 > 0 && !neg(undeclaredOut) && undeclaredOut / bal0 > 0.2;
      const passed = !!commit && commit.by < today;
      const filingBalText = bal0 !== null ? ` On the filing date, ${fmtDate(filed)}, it held ${fmt(bal0)} ${T(ctx)}${baseFromCg ? " (rebuilt from Coingecko's transfers: balance now plus sent minus received, not from the chain history)" : ""}${bal0 > 0 && delta !== null ? ` (${delta >= 0 ? "+" : ""}${((delta / bal0) * 100).toFixed(1)}% since)` : ""}.` : `${baseNote} Its balance on the filing date could not be rebuilt${st.incomplete ? ` (${st.issues.join("; ")})` : st.capped ? ` (the history read starts after it: newest ${fmtInt(st.rows.length)} balance changes of ${fmtInt(st.total)} transactions)` : ""}.`;

      if (passed || crossIn.length || bigMove || leaked) {
        const insTop = [...ins].sort((a, b) => b.change - a.change).slice(0, 4);
        const outsTop = [...outsAfter].sort((a, b) => a.change - b.change).slice(0, 3);
        const inSum = ins.reduce((s, r) => s + r.change, 0);
        const outSum = outsAfter.reduce((s, r) => s - r.change, 0);
        const flow =
          (ins.length ? ` Since the filing it received ${fmt(inSum)} ${T(ctx)}: ${insTop.map((r) => inWords(r, T(ctx))).join("; ")}${ins.length > insTop.length ? `, and ${ins.length - insTop.length} smaller inflow${ins.length - insTop.length === 1 ? "" : "s"}` : ""}.` : "") +
          (outsAfter.length ? ` It sent out ${fmt(outSum)} ${T(ctx)}: ${outsTop.map((r) => outWords(r, T(ctx))).join("; ")}${outsAfter.length > outsTop.length ? `, and ${outsAfter.length - outsTop.length} more` : ""}.` : "");
        const commitText = commit ? ` The filing says: "${commit.sentence}"${passed ? ` That date, ${fmtDate(commit.by)}, has passed${commit.by <= filed && bal0 !== null && !neg(bal0) ? `, and it had already passed on the filing date, when the wallet held ${fmt(bal0)} ${T(ctx)}` : ""}.` : ""}` : "";
        const questions: string[] = [];
        if (passed) questions.push(`Why does the ${role} hold ${fmt(h.balance)} ${T(ctx)} after ${monthYear(commit!.by)}, when the filing expected it to be empty by then?`);
        for (const [src, rows] of byRole(crossIn)) questions.push(crossingQuestion(src, role, rows, ctx));
        const undeclaredBig = ins.filter((r) => isUndeclaredWallet(r) && supply && r.change >= supply * 0.005).sort((a, b) => b.change - a.change)[0];
        if (questions.length && undeclaredBig && roleClass(role) === "insider") questions.push(`Whose wallet is ${short(undeclaredBig.counterparty!, 4)}, which sent ${fmt(undeclaredBig.change)} ${T(ctx)} on ${fmtDate(undeclaredBig.at)}? The filing doesn't declare it.`);
        const asked = questions.length > 0;
        const head = bal0 !== null ? `${fmtCompact(h.balance)} ${T(ctx)} now, ${fmtCompact(bal0)} on the filing date` : `${fmtCompact(h.balance)} ${T(ctx)} now`;
        const parts: string[] = [];
        if (passed) parts.push(`filing expected it empty by ${monthYear(commit!.by)}`);
        if (crossIn.length) parts.push(`${fmtCompact(crossIn.reduce((s, r) => s + r.change, 0))} in from declared ${crossIn[0].counterpartyDeclared}`);
        return {
          verdict: "changed",
          explanationRequested: asked,
          ...withMoved,
          decidedBy: ["chain"],
          timeline: uniqRows([...insTop, ...outsTop]),
          headline: fitHeadline(head, parts),
          said,
          shows: `The wallet holds ${fmt(h.balance)} ${T(ctx)} at slot ${fmtInt(h.slot)}${pct ? ` (${pct.toFixed(2)}% of supply)` : ""}.${filingBalText}${flow}${commitText}${asked ? ` Explanation requested: ${questions.join(" ")}` : ""}`,
          note: [h.note, asked ? "Asked as a question: the chain shows where the tokens went, not why. Only the issuer can say." : bigMove ? `The balance moved by more than ${tight ? "a quarter" : "half"} since the filing date; nothing is asked of the issuer.` : "A fifth or more of the filing-date balance left for wallets the filing does not declare; nothing is asked of the issuer."].filter(Boolean).join(" "),
          tolerance: "± 25% (team, investor, treasury, reserve) or ± 50% of the filing-date balance; 20% to undeclared wallets; the filing's own dates; moves across roles",
          delta: delta !== null ? { tokens: delta, usd: usd(delta, ctx), percent: bal0 ? (delta / bal0) * 100 : undefined } : undefined,
        } as Draft;
      }

      // No filing-date balance, so nothing to compare today's balance with: never a Holds.
      if (bal0 === null)
        return cant("No filing-date balance", said, withMoved.exhibits, `The wallet holds ${fmt(h.balance)} ${T(ctx)} at slot ${fmtInt(h.slot)}${pct ? ` (${pct.toFixed(2)}% of supply)` : ""}.${filingBalText}${agreeNote(h, ctx)}${mv.text} Without the balance on the filing date the wallet can't be ruled to have kept what it held, so this is not a Holds.`);
      if (c.values.amount) {
        const rel = (h.balance - c.values.amount) / c.values.amount;
        if (Math.abs(rel) > 0.05)
          return cant(`${fmtCompact(h.balance)} now vs ${fmtCompact(c.values.amount)} stated`, `${role} holds ${fmt(c.values.amount)} ${T(ctx)}.`, withMoved.exhibits, `The wallet holds ${fmt(h.balance)} ${T(ctx)} at slot ${fmtInt(h.slot)} (${rel > 0 ? "+" : ""}${(rel * 100).toFixed(1)}%).${filingBalText} The stated amount is not dated, so the gap is not ruled a difference.${mv.text}`);
      }
      // A wallet named for one allocation bucket can't hold more than that bucket.
      const bk = bucketsFor(role, ctx).filter((b) => typeof b.amount === "number");
      // Ruled Can't check, not Differs: one wallet often holds several buckets.
      if (bk.length === 1 && h.balance > bk[0].amount! * 1.05)
        return draft("cant_check", {
          ...withMoved,
          headline: `${fmtCompact(h.balance)}, more than the ${fmtCompact(bk[0].amount!)} ${bk[0].label} bucket`,
          said,
          shows: `The wallet holds ${fmt(h.balance)} ${T(ctx)} at slot ${fmtInt(h.slot)}, ${fmt(h.balance - bk[0].amount!)} more than the ${fmt(bk[0].amount!)} the filing allocates to "${bk[0].label}".${filingBalText}${agreeNote(h, ctx)}${mv.text}`,
          note: "The wallet's label shares a word with one allocation bucket, and it holds more than that bucket. One wallet often holds several buckets; the filing doesn't say which this one holds, so the gap is not ruled a difference.",
          tolerance: "bucket + 5%",
        });
      // Two sources: where Coingecko indexes the wallet, its balance must agree with the chain.
      if (h.cgBalance !== null && Math.abs(h.cgBalance - h.balance) > Math.max(1, h.balance * 0.01))
        return cant(`Chain ${fmtCompact(h.balance)}, Coingecko ${fmtCompact(h.cgBalance)}`, said, withMoved.exhibits, `The chain shows ${fmt(h.balance)} ${T(ctx)} at slot ${fmtInt(h.slot)}; Coingecko's wallet balance shows ${fmt(h.cgBalance)} (${(((h.cgBalance - h.balance) / h.balance) * 100).toFixed(1)}%). A Holds needs both sources to agree within 1%, so this waits for the next run.${filingBalText}${mv.text}`);
      const commitHold = commit ? ` The filing says: "${commit.sentence}" That date, ${fmtDate(commit.by)}, is still ahead.` : "";
      return draft("holds", {
        ...withMoved,
        decidedBy: h.cgBalance !== null ? ["chain", "coingecko"] : ["chain"],
        headline: `${fmt(h.balance)} ${T(ctx)}${pct ? ` (${pct.toFixed(2)}% of supply)` : ""}`,
        said,
        shows: `The wallet holds ${fmt(h.balance)} ${T(ctx)} at slot ${fmtInt(h.slot)}${ctx.priceUsd ? `, about ${fmtUsd(h.balance * ctx.priceUsd)}` : ""}.${filingBalText}${agreeNote(h, ctx)}${mv.text}${commitHold}`,
        tolerance: "> 0.01% of supply or $1,000; ± 25% / 50% of the filing-date balance; < 20% to undeclared wallets",
      });
    }

    // Empty or negligible: read the wallet's own history.
    const st = await walletStory(h, ctx, supply);
    const ex = [...h.exhibits, ...st.exhibits];
    const nowWord = h.balance > 0 ? `${fmt(h.balance)} ${T(ctx)} (negligible)` : `0 ${T(ctx)}`;
    // No stated amount: a pool or program address often keeps its tokens in vaults it doesn't own,
    // so an empty history is not ruled a difference.
    if (!st.rows.length && !historyComplete(st))
      return cant("Can't check (read failed)", said, ex, `The wallet holds ${nowWord} at slot ${fmtInt(h.slot)}, but its transaction history could not be read in full${st.issues.length ? ` (${st.issues.join("; ")})` : " (a read failed or was capped)"}. A failed or partial read is never taken as "no movements", so no ruling is made; the next run reads it again.`);
    if (!st.rows.length && !c.values.amount)
      return cant(`Never held ${T(ctx)} directly`, said, ex, `The wallet holds ${nowWord} at slot ${fmtInt(h.slot)} and its token accounts show no ${T(ctx)} movements. The filing labels it "${role}" but states no amount. A pool or program address often keeps its tokens in vault accounts owned by another authority, so this is not ruled a difference; the filing would need to name the vault or an amount.`);
    if (!st.rows.length)
      return draft("differs", { ...base, exhibits: ex, headline: `${nowWord}; no history`, said, shows: `The wallet holds ${nowWord} at slot ${fmtInt(h.slot)} and its token accounts show no ${T(ctx)} movements.` });
    if (!st.capped && !st.incomplete && (!st.peak || neg(st.peak.balanceAfter)) && !c.values.amount)
      return cant(`Never held ${T(ctx)} that counts`, said, ex, `The wallet holds ${nowWord} at slot ${fmtInt(h.slot)}, and its whole ${T(ctx)} history (${st.rows.length} balance change${st.rows.length === 1 ? "" : "s"}) never went above ${fmt(st.peak?.balanceAfter ?? 0)}. The filing labels it "${role}" but states no amount, so a treasury that holds other assets is not ruled a difference.`);
    const lastRow = st.rows[st.rows.length - 1];
    for (const e of ex) if (e.method === "getTransaction") e.explorer = explorer.tx(lastRow.tx);
    const emptied = st.emptied ?? lastRow;
    const emptyAtFiling = st.balAtFiling !== null ? neg(st.balAtFiling) : emptied.at.slice(0, 10) <= filed;
    const historyNote = [
      h.note,
      st.incomplete ? `History incomplete: ${st.issues.join("; ")}. No peak or ranking is printed.` : st.capped ? `History read: the newest ${st.rows.length} balance changes of ${st.total} transactions; a peak is the highest within them.` : undefined,
    ]
      .filter(Boolean)
      .join(" ");
    const peakText = st.peak ? ` ${st.capped ? `Its highest balance within the ${fmtInt(st.rows.length)} balance changes read was` : "It peaked at"} ${fmt(st.peak.balanceAfter)} ${T(ctx)} on ${fmtDate(st.peak.at)}.` : "";
    const filingBal = st.balAtFiling !== null ? ` On the filing date, ${fmtDate(filed)}, it held ${fmt(st.balAtFiling)} ${T(ctx)}.` : "";
    // the outflows a ruling is about: since the filing (Changed), or since the peak (Differs)
    const window = emptyAtFiling ? (st.peak ? st.rows.slice(st.rows.indexOf(st.peak) + 1) : st.rows) : st.rows.filter(isAfter);
    const outs = window.filter((r) => r.change < 0);
    const named = await nameRows(outs, ctx);
    const outSum = outs.reduce((s, r) => s - r.change, 0);
    const internal = outs.filter((r) => r.counterpartyDeclared);
    const internalSum = internal.reduce((s, r) => s - r.change, 0);
    const timeline = uniqRows([...[...outs].sort((a, b) => a.change - b.change).slice(0, 4), lastRow, ...(st.peak ? [st.peak] : [])]);
    // Moves from this wallet across roles (community or treasury tokens into a team or investor wallet) are asked about.
    const crossOut = outs.filter((r) => r.counterpartyDeclared && crossesRoles(role, r.counterpartyDeclared) && !neg(-r.change));
    const crossQs = [...byRole(crossOut)].map(([dest, rows]) => crossingQuestion(role, dest, rows, ctx));
    const askText = crossQs.length ? ` Explanation requested: ${crossQs.join(" ")}` : "";

    // Internal: the balance went to other wallets the same filing declares. It holds only while they still hold it, and the move kept within one role class.
    if (outSum > 0 && internalSum / outSum >= 0.9) {
      const f = await followDestinations(internal, ctx, supply);
      ex.push(...f.exhibits);
      const movedText = [...internal].sort((a, b) => a.change - b.change).slice(0, 3).map((r) => outWords(r, T(ctx))).join("; ");
      const first = [...internal].sort((a, b) => (a.at < b.at ? -1 : 1))[0];
      if (f.holds && !crossQs.length)
        return draft("holds", {
          exhibits: ex,
          slot: h.slot,
          timeline,
          headline: `Moved to declared ${first.counterpartyDeclared} ${fmtDate(first.at)}; still held there`,
          said,
          shows: `The wallet holds ${nowWord} at slot ${fmtInt(h.slot)}. ${fmt(internalSum)} of the ${fmt(outSum)} ${T(ctx)} that left it ${emptyAtFiling ? "since its peak" : "since the filing"} went to wallets this filing also declares, for the same kind of role: ${movedText}. ${f.notes.join("; ")}, at least the amount moved there.`,
          note: [historyNote, "A move between two wallets of the same role that the same filing declares is internal, and the receiving wallet still holds the tokens."].filter(Boolean).join(" "),
        });
      // the destination's own events, marked as such: they are not this wallet's balance changes
      const fateRows = f.fates.map((x) => ({ ...x.row, via: `at declared ${x.role} ${short(x.dest, 4)}` }));
      const fateAfter = fateRows.length ? fateRows.every((r) => isAfter(r)) : isAfter(first);
      const fateShort = f.holds
        ? "still held there"
        : f.fates.length
          ? f.fates
              .slice(0, 2)
              .map((x) => (x.row.kind === "burn" ? `burned there ${fmtDate(x.row.at)}` : x.row.counterpartyDeclared ? `moved on to declared ${x.row.counterpartyDeclared} ${fmtDate(x.row.at)}` : `${fmtCompact(-x.row.change)} left there ${fmtDate(x.row.at)}`))
              .join(", ")
          : "no longer held there";
      const fateText = f.fates.length && !f.holds ? ` From there: ${f.fates.map((x) => `${short(x.dest, 4)} (declared: ${x.role}): ${outWords(x.row, T(ctx))} (tx ${short(x.row.tx, 6)})`).join("; ")}.` : "";
      const verdict: Verdict = !emptyAtFiling || fateAfter ? "changed" : "differs";
      return {
        verdict,
        explanationRequested: verdict === "differs" || crossQs.length > 0,
        exhibits: ex,
        slot: h.slot,
        timeline: uniqRows([...timeline, ...fateRows]),
        headline: fitHeadline(`Moved to declared ${first.counterpartyDeclared} ${fmtDate(first.at)}`, [fateShort, ...(crossQs.length ? ["a move across roles, asked about"] : [])]),
        said,
        shows: `The wallet holds ${nowWord} at slot ${fmtInt(h.slot)}.${filingBal} ${fmt(internalSum)} ${T(ctx)} left it for wallets this filing also declares: ${movedText}. ${f.notes.join("; ")}${f.holds ? "." : `, less than the ${fmt(f.movedSum)} moved there.`}${fateText}${askText}`,
        note: [historyNote, crossQs.length ? "Tokens moved from one kind of role to another (community, DAO or treasury into a team or investor wallet); Sworn asks why, as a question." : "A move to another declared wallet holds only while that wallet still holds the tokens; here they did not stay."].filter(Boolean).join(" ") || undefined,
      } as Draft;
    }

    // One hop: where did the largest outflow to an undeclared wallet go, and is it still there?
    // A program account (a claim distributor, a vesting contract) is named by its program instead.
    let hop = "";
    const big = [...outs].filter(isUndeclaredWallet).sort((a, b) => a.change - b.change)[0];
    if (big?.counterparty) {
      const tb = await ctx.fx.tokenBalance(big.counterparty, ctx.meta.mint);
      ex.push(tb.exhibit);
      if (tb.bal) hop = ` The largest outflow to a wallet this filing doesn't declare, ${fmt(-big.change)} to ${short(big.counterparty, 4)} (${big.counterpartyName ?? "a plain wallet"}), is held there as ${fmt(tb.bal.total)} ${T(ctx)} now. The filing does not declare this address.`;
    }
    const prog = [...outs].filter(isProgramRow).sort((a, b) => a.change - b.change)[0];
    if (prog?.counterparty) {
      const cl = named.get(prog.counterparty);
      const tb = await ctx.fx.tokenBalance(prog.counterparty, ctx.meta.mint);
      ex.push(tb.exhibit);
      hop += ` ${fmt(-prog.change)} went to ${short(prog.counterparty, 4)}, ${prog.counterpartyName}${cl?.setup ? `, set up with ${cl.setup} (tx ${short(cl.setupTx ?? "", 6)})` : ""}; it holds ${fmt(tb.bal?.total ?? 0)} ${T(ctx)} now. A program account is not a wallet.`;
    }
    const burned = outs.filter((r) => r.kind === "burn");
    const burnedSum = burned.reduce((s, r) => s - r.change, 0);
    const lastText = lastRow.change < 0 ? outWords(lastRow, T(ctx)) : `${fmt(lastRow.change)} in on ${fmtDate(lastRow.at)}`;

    if (emptyAtFiling) {
      const ranked = st.largest.length ? ` Largest outflows ${st.capped ? "within the history read" : "since"}: ${st.largest.map((r) => outWords(r)).join("; ")}.` : "";
      const head = !st.incomplete ? headlineRows(outs, role).slice(0, 1).map(outShort) : [];
      return draft("differs", {
        exhibits: ex,
        slot: h.slot,
        timeline,
        note: historyNote || undefined,
        headline: fitHeadline(`${nowWord} since ${fmtDate(emptied.at)}`, head),
        said,
        shows: `The wallet holds ${nowWord} at slot ${fmtInt(h.slot)}.${peakText}${filingBal}${ranked} Its last movement was ${lastText}, before the filing date of ${fmtDate(filed)}.${hop}`,
      });
    }

    // Emptied after the filing: Changed since filing. Only events after the filing date are cited, burns first.
    const since = [...outs].sort((a, b) => a.change - b.change);
    const parts = burnedSum >= outSum * 0.9 && burned.length ? [burnPhrase(burned.map((b) => ({ amount: -b.change, at: b.at })))] : headlineRows(since, role).map(outShort);
    const before = st.rows.filter((r) => !isAfter(r) && r.change < 0).sort((a, b) => a.change - b.change).slice(0, 2);
    const beforeText = before.length && !st.incomplete ? ` Before the filing ${st.capped ? "(within the history read) " : ""}its largest outflows were ${before.map((r) => outWords(r)).join("; ")}.` : "";
    const sinceText = since.length ? ` Since the filing: ${[...since].sort((a, b) => (a.at < b.at ? -1 : 1)).map((r) => outWords(r)).join("; ")}.` : "";
    const burnSupply = burned.length ? ` A burn removes the tokens from supply; nobody received them.` : "";
    return {
      verdict: "changed",
      explanationRequested: crossQs.length > 0,
      exhibits: ex,
      slot: h.slot,
      timeline,
      note: [historyNote, crossQs.length ? "Tokens moved from one kind of role to another (community, DAO or treasury into a team or investor wallet); Sworn asks why, as a question." : burnedSum >= outSum * 0.9 && burned.length ? "The reserve was burned after the filing; nothing is asked of the issuer." : "Nothing is asked of the issuer."].filter(Boolean).join(" ") || undefined,
      headline: fitHeadline(`${nowWord} since ${fmtDate(emptied.at)}`, parts.length ? parts : ["after the filing date"]),
      said,
      shows: `The wallet holds ${nowWord} at slot ${fmtInt(h.slot)}.${filingBal}${peakText}${sinceText}${burnSupply}${beforeText}${hop}${askText}`,
    } as Draft;
  },
};

const W203: VerifierDef = {
  code: "W-203",
  version: 2,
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
      shows: `The wallet holds ${fmt(h.balance)} ${T(ctx)}; Coingecko's total − circulating is ${fmt(md.total_supply)} − ${fmt(md.circulating_supply)} = ${fmt(nonCirc)} (gap ${fmt(nonCirc - h.balance)}, ${((Math.abs(nonCirc - h.balance) / md.total_supply) * 100).toFixed(2)}% of supply, ${(Math.abs(rel) * 100).toFixed(2)}% of the non-circulating figure; the ruling's 2% tolerance is of that figure).`,
      tolerance: "2%",
      exhibits: okEx(...h.exhibits, coin.exhibit),
      slot: h.slot,
      delta: { tokens: h.balance - nonCirc, usd: usd(h.balance - nonCirc, ctx), percent: rel * 100 },
    });
  },
};

const W204: VerifierDef = {
  code: "W-204",
  version: 2,
  family: "Wallets",
  title: "Wallet sum",
  rule: "The wallets the statement names, or the filing's declared wallets whose label shares a word with the holder, are read. One wallet or the sum must match the stated amount (or percent of supply). An allocation or as-of figure that no longer matches is not ruled a difference, because balances on the filing date are not re-read.",
  tolerance: "5% for about/~, else 2%",
  sources: ["RPC getTokenAccountsByOwner(address, {mint}), once per wallet", "GET /onchain/wallets/{address}/balances?networks=solana, once per wallet"],
  async run(c, ctx) {
    let addrs = [c.values.address, ...(c.values.addresses ?? [])].filter(Boolean) as string[];
    const role = c.values.role ?? c.subject ?? "";
    let mapped = false;
    if (!addrs.length && role) {
      const want = new Set(words(role, ctx));
      addrs = ctx.claims
        .filter((x) => (x.type === "declared_wallet" || x.type === "declared_address") && x.values.address && x.values.address !== ctx.meta.mint && words(x.values.role ?? "", ctx).some((w) => want.has(w)))
        .map((x) => x.values.address!);
      addrs = [...new Set(addrs)];
      mapped = addrs.length > 0;
    }
    const said = `${role || "The named wallets"} hold${c.values.approximate ? " about" : ""} ${c.values.amount ? fmt(c.values.amount) + " " + T(ctx) : c.values.percent + "% of supply"}.`;
    if (!addrs.length) return cant("No declared wallet carries this label", said);
    const m = await ctx.fx.mint(ctx.meta.mint);
    const target = c.values.amount ?? (c.values.percent && m.info ? (c.values.percent / 100) * m.info.supply : null);
    if (!target) return cant("No amount to compare", said);
    const tol = c.values.approximate ? 0.05 : 0.02;
    let sum = 0;
    const ex: Exhibit[] = [];
    const each: { a: string; bal: number }[] = [];
    for (const a of addrs) {
      const h = await holdingOf(a, ctx);
      sum += h.balance ?? 0;
      each.push({ a, bal: h.balance ?? 0 });
      ex.push(...h.exhibits);
    }
    const single = each.find((x) => Math.abs(x.bal - target) / target <= tol);
    if (single && addrs.length > 1)
      return draft("holds", {
        headline: `${short(single.a, 4)} holds ${fmtCompact(single.bal)}`,
        said,
        shows: `Of the ${addrs.length} wallets labelled "${role}" in the filing, ${short(single.a, 4)} holds ${fmt(single.bal)} ${T(ctx)} at slot ${fmtInt(m.info?.slot)}, ${(((single.bal - target) / target) * 100).toFixed(2)}% from the stated ${fmt(target)}.`,
        tolerance: c.values.approximate ? "5%" : "2%",
        exhibits: ex,
        slot: m.info?.slot,
      });
    const rel = (sum - target) / target;
    const head = `${addrs.length} wallet${addrs.length > 1 ? "s" : ""} hold ${fmtCompact(sum)} (${rel > 0 ? "+" : ""}${(rel * 100).toFixed(1)}%)`;
    const shows = `${addrs.length} wallet${addrs.length > 1 ? "s" : ""}${mapped ? ` labelled "${role}" in the filing` : ""} hold ${fmt(sum)} ${T(ctx)} at slot ${fmtInt(m.info?.slot)}, ${(rel * 100).toFixed(1)}% ${rel >= 0 ? "above" : "below"} the stated ${fmt(target)}.`;
    if (Math.abs(rel) <= tol) return draft("holds", { headline: head, said, shows, tolerance: c.values.approximate ? "5%" : "2%", exhibits: ex, slot: m.info?.slot, delta: { tokens: sum - target, usd: usd(sum - target, ctx), percent: rel * 100 } });
    const dated = !!c.values.asOf || /launch|initial|allocation|tge|genesis/i.test(c.quote) || monthsBetween(ctx.meta.filedDate, ctx.now.toISOString()) > 1;
    if (dated || mapped) return cant(head, said, ex, `${shows} A launch allocation or dated holding is compared with balances now; the balance on the stated date is not re-read, so the gap is not ruled a difference.`);
    return draft("differs", { headline: head, said, shows, tolerance: c.values.approximate ? "5%" : "2%", exhibits: ex, slot: m.info?.slot, delta: { tokens: sum - target, usd: usd(sum - target, ctx), percent: rel * 100 } });
  },
};

const W202: VerifierDef = {
  code: "W-202",
  version: 2,
  family: "Wallets",
  title: "Locked wallet hasn't moved",
  rule: "Any outgoing transfer of this token from the wallet after the filing date and before the lock ends is a breach. Coingecko's transfers are read in windows of 30 days or less, up to today (UTC), following the cursor with a page budget per window (10) under a ceiling (80); a walk the budget stopped that found nothing is Can't check, never Holds. For the devnet demonstration token the chain's own history is read instead, and with a stated locked amount the rule is net: the lock is breached while the wallet holds less than that amount, and a breach whose tokens came back is ruled Holds as cured, with both transactions kept.",
  tolerance: "zero outflows",
  sources: ["GET /onchain/networks/solana/wallets/{address}/transfers?token={mint}&direction=out&from=&to=&cursor=", "RPC accountSubscribe + getTransaction (watcher)"],
  async run(c, ctx) {
    const addr = c.values.address!;
    const until = c.values.until;
    const said = `${short(addr, 4)} is locked${until ? " until " + fmtDate(until) : ""}; no transfers out.`;
    const from = ctx.meta.filedDate;
    const today = ctx.now.toISOString().slice(0, 10);
    const to = until && until < today ? until : today;
    if (ctx.fx.opts.noCg) {
      // Devnet: the chain's own history. With a stated locked amount the rule is net: the
      // balance must still be at least the locked amount. Tokens that left and came back are
      // a breach that was cured, and the ruling says so with both transactions.
      const h = await holdingOf(addr, ctx);
      const hist = await ctx.fx.history(h.holder, ctx.meta.mint, h.tokenAccounts, 24);
      const moves = hist.moves.filter((x) => x.at.slice(0, 10) >= from && x.at.slice(0, 10) <= to);
      const outs = moves.filter((x) => x.change < 0);
      const ex = [...h.exhibits, ...hist.exhibits];
      const tl = moves.slice(-6).map((x) => ({ at: x.at, tx: x.tx, change: x.change, balanceAfter: 0, counterparty: x.counterparty }));
      const locked = c.values.amount ?? null;
      const bal = h.balance ?? 0;
      const net = locked !== null ? Math.max(0, locked - bal) : outs.reduce((s2, x) => s2 - x.change, 0);
      if (!outs.length && (hist.missing?.length || !ex.some((e) => /getSignaturesForAddress/.test(e.method ?? "") && (e.status === undefined || e.status === 200))))
        return cant("Can't check (read failed)", said, ex, `The wallet's token history on Solana ${ctx.meta.cluster ?? "mainnet"} could not be read in full, so "no outflows" is not ruled. The next run reads it again.`);
      if (!outs.length) return draft("holds", { headline: `No outflows since ${fmtDate(from)}`, said, shows: `The wallet's token history on Solana ${ctx.meta.cluster ?? "mainnet"} shows no outgoing ${T(ctx)} since ${fmtDate(from)}; it holds ${fmt(bal)} ${T(ctx)}.`, exhibits: ex, slot: h.slot, tolerance: "zero outflows" });
      const last = outs[outs.length - 1];
      if (locked !== null && net <= locked * 1e-9) {
        const back = moves.filter((x) => x.change > 0 && x.at >= last.at).pop();
        return draft("holds", {
          headline: `Cured: ${fmt(-last.change)} ${T(ctx)} returned`,
          said,
          shows: `The locked wallet holds ${fmt(bal)} ${T(ctx)}, at least the ${fmt(locked)} the filing locks. Its latest outflow, ${fmt(-last.change)} ${T(ctx)} to ${last.counterparty ? short(last.counterparty, 4) : "?"} (tx ${short(last.tx, 6)}), ${back ? `came back in tx ${short(back.tx, 6)}` : "was matched by later inflows"}, so the breach was cured. The history keeps both.`,
          exhibits: ex,
          slot: h.slot,
          timeline: tl,
          tolerance: "net outflow zero",
          note: "Net rule: a lock is breached while the wallet holds less than the locked amount. Every outflow stays in the history.",
        });
      }
      return draft("breached", {
        headline: `${fmt(net)} ${T(ctx)} moved out`,
        said,
        shows: `${outs.length} outgoing transfer${outs.length > 1 ? "s" : ""} from the locked wallet since ${fmtDate(from)}; latest ${fmt(-last.change)} ${T(ctx)} on ${fmtDate(last.at)} to ${last.counterparty ? short(last.counterparty, 4) : "?"} (tx ${short(last.tx, 6)}). The wallet holds ${fmt(bal)} ${T(ctx)}${locked !== null ? `, ${fmt(net)} below the ${fmt(locked)} locked` : ""}.`,
        exhibits: [...ex, { source: "solana-rpc", label: "Outgoing transfer", method: "getTransaction", at: last.at, excerpt: last.tx, explorer: explorer.tx(last.tx, ctx.meta.cluster) }],
        slot: h.slot,
        timeline: tl,
        tolerance: locked !== null ? "net outflow zero" : "zero outflows",
        delta: { tokens: -net, usd: usd(-net, ctx) },
      });
    }
    const t = await ctx.fx.cgTransfersAll(addr, { token: ctx.meta.mint, direction: "out", from, to });
    if (!t.ok && !t.rows.length) return cant("Coingecko transfers unavailable at this run", said, t.exhibits.slice(0, 1), t.error);
    const outRows = t.rows.filter((x: any) => x.direction === "out");
    const burnRows = outRows.filter(isCgBurn);
    const rows = outRows.filter((x: any) => !isCgBurn(x));
    const burnedTotal = burnRows.reduce((s: number, x: any) => s + Number(x.amount), 0);
    const burnNote = burnRows.length ? ` ${fmt(burnedTotal)} ${T(ctx)} was burned from it (${burnRows.length} burn${burnRows.length === 1 ? "" : "s"}, Coingecko rows with no receiver); a burn is not a transfer.` : "";
    if (rows.length === 0 && t.capped)
      return cant("Transfer history not read in full", said, t.exhibits.slice(0, 3), `Coingecko lists no outgoing ${T(ctx)} transfers in the ${(t as any).windowsRead ?? 0} of ${nOf(t.windows, "monthly window")} read in full; the page budget stopped the walk before the rest, so a quiet lock is not ruled Holds.${burnNote}`);
    if (rows.length === 0 && burnRows.length)
      return { verdict: "changed", explanationRequested: false, headline: `${fmtCompact(burnedTotal)} ${T(ctx)} burned from the lock`, said, shows: `Coingecko lists no outgoing ${T(ctx)} transfers to anyone between ${fmtDate(from)} and ${fmtDate(to)} (${nOf(t.windows, "window")}).${burnNote}`, exhibits: t.exhibits.slice(0, 3), tolerance: "zero outflows (burns counted apart)", note: "Burned tokens left supply; nobody received them. Nothing is asked of the issuer." } as Draft;
    if (rows.length === 0 && (!t.ok || !t.exhibits.length))
      return cant("Can't check (read failed)", said, t.exhibits.slice(0, 1), `Coingecko's transfer list for the wallet was not read in full, so "no outflows" is not ruled. The next run reads it again.`);
    if (rows.length === 0)
      return draft("holds", { headline: `No outflows since ${fmtDate(from)}`, said, shows: `Coingecko lists no outgoing ${T(ctx)} transfers from the wallet between ${fmtDate(from)} and ${fmtDate(to)} (${nOf(t.windows, "window")}).`, exhibits: t.exhibits.slice(0, 3), tolerance: "zero outflows" });
    const total = rows.reduce((s: number, x: any) => s + Number(x.amount), 0);
    const first = rows.sort((a: any, b: any) => (a.block_timestamp > b.block_timestamp ? 1 : -1))[0];
    return draft("breached", {
      headline: `${t.capped ? "≥ " : ""}${fmt(total)} ${T(ctx)} moved out`,
      said,
      shows: `${t.capped ? "At least " : ""}${rows.length} outgoing transfer${rows.length > 1 ? "s" : ""} totalling ${fmt(total)} ${T(ctx)} since ${fmtDate(from)}; first on ${fmtDate(first.block_timestamp)} (tx ${short(first.tx_hash, 6)}).${burnNote}`,
      exhibits: okEx(...t.exhibits.slice(0, 3), { source: "coingecko", label: "First outgoing transfer", at: first.block_timestamp, excerpt: first.tx_hash, explorer: explorer.tx(first.tx_hash) }),
      delta: { tokens: -total, usd: usd(-total, ctx) },
    });
  },
};

// Known programs, so a role like "an Orca pool" can be checked by the owner program.
const KNOWN_PROGRAMS: Record<string, { name: string; words: RegExp }> = {
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: { name: "Orca Whirlpools", words: /orca|whirlpool/i },
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: { name: "Raydium CLMM", words: /raydium|clmm|concentrated/i },
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": { name: "Raydium AMM v4", words: /raydium|amm/i },
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: { name: "Raydium CPMM", words: /raydium|cpmm/i },
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: { name: "Meteora DLMM", words: /meteora|dlmm/i },
  "6LtLpnUFNByNXLyCoK9wA2MykKAmQNZKBdY8s47dehDc": { name: "Kamino Liquidity", words: /kamino/i },
  KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD: { name: "Kamino Lend", words: /kamino|klend|lend/i },
  GovER5Lthms3bLBqWub97yVrMmEogzX7xNjdXpPPCVZw: { name: "spl-governance (Realms)", words: /realms|governance|dao|proposal/i },
  LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn: { name: "Jupiter Lock", words: /jupiter lock|lock\.jup|locked/i },
  LocktDzaV1W2Bm9DeZeiyz4J9zs4fRqNiYqQyracRXw: { name: "a token lock program (LocktD…)", words: /\block/i },
  magnaSHyv8zzKJJmr8NSz5JXmtdGDTTFPEADmvNAwbj: { name: "Magna (vesting)", words: /magna|vesting/i },
  strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m: { name: "Streamflow", words: /streamflow|vesting|stream/i },
  [SQUADS_V4_PROGRAM]: { name: "Squads v4", words: /squads|multisig/i },
  SMPLecH534NA9acpos4G6x7uf3LWbCAwZQE9e8ZekMu: { name: "Squads v3", words: /squads|multisig/i },
};

/** Where in an account's bytes a pubkey is recorded (first offset), or -1. */
function offsetOf(bytes: Buffer | null, key: string): number {
  if (!bytes) return -1;
  try {
    return bytes.indexOf(new PublicKey(key).toBuffer());
  } catch {
    return -1;
  }
}

const W205: VerifierDef = {
  code: "W-205",
  version: 3,
  family: "Wallets",
  title: "Declared address and its role",
  rule: "An address the filing names must exist, and its stated role is checked where the chain records it: an upgrade authority against each declared program's program-data authority (the Squads v4 vault is derived from the multisig), a null upgrade authority against the program data, an owner or admin against the bytes of the declared account it governs, a Token-2022 extension authority against the mint, and a pool or vault against its owner program. If no record of the role is found, the ruling is \"Address exists (role not checked)\", counted with Can't check, never with Holds.",
  tolerance: "exact",
  sources: ["RPC getAccountInfo(address, {encoding: jsonParsed})", "RPC getAccountInfo(programData)", "RPC getAccountInfo(account, {encoding: base64}) (field search)", "Squads v4 vault PDA (derived)"],
  async run(c, ctx) {
    const addr = c.values.address!;
    const role = c.values.role ?? c.subject ?? "Declared address";
    const said = `${role}: ${short(addr, 6)}.`;
    const roleText = `${role} ${c.quote}`;
    const a = await ctx.fx.account(addr);
    if (!a.r.ok) return cant("Account not readable now", said, okEx(a.exhibit), a.r.error);
    const net = ctx.meta.cluster === "devnet" ? "devnet" : "mainnet";
    if (!a.exists) {
      // A wallet with no SOL has no system account but can still own token accounts.
      const tb = await ctx.fx.tokenBalance(addr, ctx.meta.mint);
      if (tb.bal && tb.bal.accounts.length)
        return draft("cant_check", { headline: "In use as a token owner (role not checked)", said, shows: `${short(addr, 6)} holds no SOL, so it has no system account, but it owns ${tb.bal.accounts.length} ${T(ctx)} token account${tb.bal.accounts.length > 1 ? "s" : ""} (${fmt(tb.bal.total)} ${T(ctx)}) on Solana ${net}. Nothing on chain records the stated role.`, exhibits: okEx(a.exhibit, tb.exhibit), slot: tb.bal.slot, class: "existence" } as Draft);
      // The filing itself may say nothing is deployed there yet.
      if (/\bnot (?:yet )?deployed|no program is deployed|none at present|not yet live|to be deployed/i.test(c.quote))
        return draft("holds", { headline: "Not deployed, as the filing says", said, shows: `There is no account at ${short(addr, 6)} on Solana ${net} at slot ${fmtInt(a.r.slot)}, which is what the filing states.`, exhibits: okEx(a.exhibit, tb.exhibit), slot: a.r.slot, class: "identity" } as Draft);
      // A closed account is not a missing one: read the address's history first.
      const sg = await ctx.fx.allSignatures(addr);
      if (!sg.sigs.length && (!sg.complete || !sg.exhibit || (sg.exhibit.status !== undefined && sg.exhibit.status !== 200)))
        return cant("Can't check (read failed)", said, okEx(a.exhibit, tb.exhibit, sg.exhibit), `There is no account at ${short(addr, 6)} on Solana ${net} at slot ${fmtInt(a.r.slot)}, but the address's transaction history could not be read, so it is not ruled missing. The next run reads it again.`);
      if (sg.sigs.length) {
        const at = (x: { blockTime: number | null }) => new Date((x.blockTime ?? 0) * 1000).toISOString();
        const lastS = sg.sigs[sg.sigs.length - 1];
        return draft("cant_check", { class: "existence", headline: `No account now; closed after ${fmtDate(at(lastS))} (role not checked)`, said, shows: `There is no account at ${short(addr, 6)} on Solana ${net} at slot ${fmtInt(a.r.slot)}, but the address has ${fmtInt(sg.sigs.length)} transaction${sg.sigs.length === 1 ? "" : "s"} from ${fmtDate(at(sg.sigs[0]))} to ${fmtDate(at(lastS))}: it existed and was closed. Its stated role can't be read from an account that no longer exists.`, exhibits: okEx(a.exhibit, tb.exhibit, sg.exhibit), slot: a.r.slot } as Draft);
      }
      return draft("differs", { headline: "No account at this address", said, shows: `There is no account at ${short(addr, 6)} on Solana ${net} at slot ${fmtInt(a.r.slot)}, it owns no ${T(ctx)} token account, and it has no transaction history.`, exhibits: okEx(a.exhibit, tb.exhibit, sg.exhibit), slot: a.r.slot });
    }
    const ex: Exhibit[] = [a.exhibit];
    const slot = a.r.slot;
    const ok = (headline: string, shows: string, extra: Partial<Draft> = {}) => draft("holds", { headline, said, shows, exhibits: ex, slot, tolerance: "exact", ...extra });
    const no = (headline: string, shows: string) => draft("differs", { headline, said, shows, exhibits: ex, slot, tolerance: "exact" });
    const vaults = a.owner === SQUADS_V4_PROGRAM ? [0, 1, 2, 3].map((i) => squadsVault(addr, i)) : [];
    const asKeys = [addr, ...vaults];
    const keyWord = (k: string) => (k === addr ? short(addr, 4) : `the Squads vault ${short(k, 4)} of ${short(addr, 4)}`);
    const nullAuth = /null upgrade authority|no upgrade authority|immutable|not upgradeable|non-upgradeable|frozen program|renounced/i.test(c.quote);

    // 1. The address is a program.
    if (a.executable && a.owner === BPF_UPGRADEABLE) {
      const p = await ctx.fx.programAuthority(addr);
      ex.push(...p.exhibits.slice(1));
      if (nullAuth) return p.authority === null ? ok("Program is immutable", `${short(addr, 6)} is a deployed program whose program data records no upgrade authority, as the filing says.`) : no(`Upgrade authority ${short(p.authority!, 4)}`, `The filing says the program can't be upgraded; its program data names ${short(p.authority!, 6)} as upgrade authority.`);
      return ok("Deployed program", `${short(addr, 6)} is a deployed, executable program; its upgrade authority is ${p.authority ? short(p.authority, 6) : "none (immutable)"}.`, { class: "identity" });
    }
    // 2. The address is a program-data account.
    const parsed = await ctx.fx.parsed(addr);
    const pinfo = parsed.value?.data?.parsed;
    if (a.owner === BPF_UPGRADEABLE && pinfo?.type === "programData") {
      ex.push(parsed.exhibit);
      const auth = (pinfo.info?.authority as string | null) ?? null;
      if (nullAuth) return auth === null ? ok("Null upgrade authority", `The program data account ${short(addr, 6)} records no upgrade authority, as the filing says.`) : no(`Upgrade authority ${short(auth!, 4)}`, `The filing says the authority is null; the program data names ${short(auth!, 6)}.`);
      return ok(`Program data; authority ${auth ? short(auth, 4) : "none"}`, `${short(addr, 6)} is a program data account; its upgrade authority is ${auth ? short(auth, 6) : "none"}.`, { class: "identity" });
    }
    // 3. An upgrade authority: compare with every program the filing declares (and any in the quote).
    if (/upgrade authority|upgrade-authority|upgrades? (are|is) (controlled|held)/i.test(roleText)) {
      const progs = new Set<string>();
      for (const x of ctx.claims) if (x.values.address && x.values.address !== addr) progs.add(x.values.address);
      for (const m of c.quote.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? []) if (m !== addr) progs.add(m);
      const matched: string[] = [];
      for (const p of progs) {
        const acc = await ctx.fx.account(p);
        if (!acc.executable || acc.owner !== BPF_UPGRADEABLE) continue;
        const pa = await ctx.fx.programAuthority(p);
        if (pa.authority && asKeys.includes(pa.authority)) {
          matched.push(`${short(p, 4)} (authority ${keyWord(pa.authority)})`);
          ex.push(...pa.exhibits.slice(1, 2));
        }
      }
      if (matched.length) return ok(`Upgrade authority of ${matched.length} declared program${matched.length > 1 ? "s" : ""}`, `The program data of ${matched.join(", ")} names this address as upgrade authority${vaults.length ? " (vault derived from the Squads v4 multisig)" : ""}.`);
    }
    // 4. A Token-2022 extension authority on this token's own mint.
    const mint = await ctx.fx.mint(ctx.meta.mint);
    const extText = JSON.stringify(mint.info?.extensions ?? []);
    const hit = asKeys.find((k) => extText.includes(k));
    if (hit) {
      const extName = (mint.info?.extensions ?? []).find((e) => JSON.stringify(e.state).includes(hit))?.extension ?? "extension";
      ex.push(mint.exhibit);
      return ok(`Recorded in the mint's ${extName}`, `The token's Token-2022 mint records ${keyWord(hit)} in its ${extName} extension.`);
    }
    // 5. An owner, admin or council recorded in a declared account it governs.
    if (/owner|admin|authority|council|guardian|manager|operator|controls?/i.test(roleText)) {
      const others = new Set<string>();
      for (const x of ctx.claims) if (x.values.address && x.values.address !== addr && x.values.address !== ctx.meta.mint) others.add(x.values.address);
      for (const m of c.quote.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? []) if (m !== addr) others.add(m);
      for (const o of others) {
        const acc = await ctx.fx.account(o);
        if (!acc.exists || acc.executable || !acc.owner || [SYSTEM_PROGRAM, TOKEN_PROGRAM, TOKEN_2022_PROGRAM, SQUADS_V4_PROGRAM, BPF_UPGRADEABLE].includes(acc.owner)) continue;
        const raw = await ctx.fx.raw(o);
        for (const k of asKeys) {
          const off = offsetOf(raw.bytes, k);
          if (off >= 0) {
            ex.push(raw.exhibit);
            const field = KNOWN_FIELDS[`${acc.owner}:${off}`];
            // A byte offset is not a role: Holds needs the decoded field name.
            if (!field) return draft("cant_check", { class: "existence", headline: `Recorded in ${short(o, 4)} at byte ${off} (field not decoded)`, said, shows: `The account ${short(o, 6)} (owned by ${programName(acc.owner)}) contains ${keyWord(k)} at byte ${off}. Sworn does not decode this program's layout, so it cannot tell which field that is, and an address found at an offset is not shown to hold the role the filing gives it.`, note: "Existence is not the role. This ruling is not counted with Holds.", exhibits: [...ex, raw.exhibit], slot });
            return ok(`Recorded in ${short(o, 4)}${field ? ` as ${field}` : ` at byte ${off}`}`, `The account ${short(o, 6)} (owned by ${programName(acc.owner)}) records ${keyWord(k)} at byte ${off}${field ? `, its ${field} field` : "; the field name is not decoded"}.`);
          }
        }
      }
    }
    // 6. A treasury or fee account a program names in its own instructions (Streamflow's
    //    streamflow_treasury: account 6 of Create, account 7 of Cancel).
    if (/revenue|fees?\b|treasury|protocol/i.test(roleText)) {
      const sg = await ctx.fx.signatures(addr, 15);
      ex.push(sg.exhibit);
      for (const s of sg.sigs.filter((x) => !x.err)) {
        const t = await ctx.fx.tx(s.signature);
        for (const op of streamflowOps(t.tx)) {
          const i = op.accounts.indexOf(addr);
          const named = (op.op === "Create" && i === 6) || (op.op === "Cancel" && i === 7);
          if (!named) continue;
          ex.push({ ...t.exhibit, label: `Streamflow ${op.op} naming the address as its treasury account`, explorer: explorer.tx(s.signature) });
          return ok(`Streamflow's treasury account (named in its ${op.op} instruction)`, `${short(addr, 6)} is the streamflow_treasury account in Streamflow's ${op.op} instruction (tx ${short(s.signature, 6)}, ${fmtDate(new Date((s.blockTime ?? 0) * 1000).toISOString())}): the account the protocol pays its fees to. The filing gives it as the account its revenue figures can be checked against.`);
        }
      }
    }
    // 7. A pool, vault or governance account of a named protocol: check the owner program.
    const known = a.owner ? KNOWN_PROGRAMS[a.owner] : undefined;
    if (known && known.words.test(roleText)) return ok(`An account of ${known.name}`, `${short(addr, 6)} is owned by ${known.name}, the protocol the filing names for it.`);
    const prog = programName(a.owner!);
    return {
      verdict: "cant_check",
      class: "existence",
      explanationRequested: false,
      headline: "Address exists (role not checked)",
      said,
      shows: `An account exists at ${short(addr, 6)}, owned by ${prog}, at slot ${fmtInt(slot)}. Sworn found no on-chain record of the role the filing gives it.`,
      note: "Existence is not the role. This ruling is not counted with Holds.",
      exhibits: ex,
      slot,
    };
  },
};

// program:offset → field name for account layouts Sworn decodes
const KNOWN_FIELDS: Record<string, string> = {
  "KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD:24": "lending_market_owner",
};

function programName(p: string): string {
  const k: Record<string, string> = {
    [SYSTEM_PROGRAM]: "the System program (a plain wallet)",
    [SQUADS_V4_PROGRAM]: "Squads v4 (a multisig)",
    [TOKEN_PROGRAM]: "the SPL Token program",
    [TOKEN_2022_PROGRAM]: "the Token-2022 program",
    [BPF_UPGRADEABLE]: "the upgradeable BPF loader (a program)",
  };
  return k[p] ?? KNOWN_PROGRAMS[p]?.name ?? short(p, 6);
}

// ---------------------------------------------------------------- Arithmetic family
const A301: VerifierDef = {
  code: "A-301",
  version: 2,
  family: "Arithmetic",
  title: "Allocation sums",
  rule: "The rows of an allocation must add up: token amounts to the stated total (± 1 token), percentages to 100 (± 0.05), and each row's amount ÷ total to its stated percentage (± 0.05 points). Tokens the rows leave out are \"not attributed in this filing\". Where a reviewer has read the issuer's own docs, the docs' buckets are shown as context, never as the basis of the ruling.",
  tolerance: "± 1 token; ± 0.05 percentage points",
  sources: ["the filing's own numbers", "the issuer's docs (context, read by a reviewer)"],
  async run(c, ctx) {
    const rows = c.values.rows ?? [];
    const pcts = rows.map((r) => r.percent).filter((x): x is number => typeof x === "number");
    const amounts = rows.map((r) => r.amount).filter((x): x is number => typeof x === "number");
    // "total: 100" next to percent-only rows is the percent total, not a token total
    const percentTotal = c.values.total === 100 && amounts.length === 0 && pcts.length === rows.length;
    const totalClaim = c.values.total && !percentTotal ? null : ctx.claims.find((x) => x.type === "total_supply" && x.values.amount && CEILING.test(x.quote)) ?? ctx.claims.find((x) => x.type === "total_supply" && x.values.amount);
    const total = (percentTotal ? null : c.values.total) ?? totalClaim?.values.amount ?? null;
    const said = `The allocation lists ${rows.length} bucket${rows.length === 1 ? "" : "s"}${total ? " of " + fmt(total) + " " + T(ctx) : pcts.length === rows.length ? " by percentage" : ""}.`;
    if (rows.length < 2) return cant("Fewer than two rows", said);
    const ex: Exhibit[] = [arith(rows.map((r) => `${r.label}: ${r.amount !== undefined && r.amount !== null ? fmt(r.amount) : "—"}${r.percent !== undefined && r.percent !== null ? " (" + r.percent + "%)" : ""}`).join("\n"), ctx, "Rows as written in the filing")];
    if (totalClaim) ex.push(filingExhibit(totalClaim, ctx));
    const problems: string[] = [];
    let headline = "";
    let gapTokens = 0;
    if (amounts.length === rows.length && total) {
      const sum = amounts.reduce((s, x) => s + x, 0);
      if (Math.abs(sum - total) > 1) {
        gapTokens = total - sum;
        problems.push(sum < total ? `the categories cover ${fmt(sum)} of ${fmt(total)} (${((sum / total) * 100).toFixed(1)}%); ${fmt(total - sum)} are not attributed to any category in this filing` : `the categories add up to ${fmt(sum)}, ${fmt(sum - total)} more than the ${fmt(total)} total`);
        headline = sum < total ? `${fmt(sum)} of ${fmt(total)}; ${fmtCompact(total - sum)} not attributed in this filing` : `${fmt(sum)} listed, ${fmtCompact(sum - total)} over ${fmtCompact(total)}`;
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
    // Rows that cover well under the total, with percentages that agree with their own amounts,
    // are one part of the allocation (sale rounds, say), not the whole table.
    const covered = amounts.length === rows.length && total ? amounts.reduce((s, x) => s + x, 0) / total : null;
    const rowsConsistent = !problems.some((p) => p.includes(" is ") && p.includes("% of "));
    if (covered !== null && covered < 0.6 && rowsConsistent)
      return cant(`Part of the allocation: ${(covered * 100).toFixed(0)}% of supply`, said, ex, `${rows.length === 1 ? "This row covers" : `These ${rows.length} rows cover`} ${fmt(amounts.reduce((s, x) => s + x, 0))} of ${fmt(total!)} ${T(ctx)}, and each row's percentage matches its amount. A table this partial is most likely one part of the allocation (such as the sale rounds), so the missing share is not ruled as unattributed.`);
    const ctxNote = docsContext(rows, total, gapTokens, ctx, ex);
    // The issuer's own docs reconcile every row: lead with the likely cause, not the gap.
    const clerical = /transcription error in the filing is the likely cause/.test(ctxNote);
    if (clerical && headline) headline = `Likely transcription error: ${headline}`;
    if (problems.length === 0)
      return draft("holds", { headline: `Rows add up${total ? " to " + fmtCompact(total) : " to 100%"}`, said, shows: `Every check passes: ${[amounts.length === rows.length && total ? "amounts sum to the total" : "", pcts.length === rows.length ? "percentages sum to 100" : ""].filter(Boolean).join(", ")}.`, exhibits: ex, tolerance: "± 1 token; ± 0.05 points" });
    return draft("doesnt_add_up", {
      headline,
      said,
      shows: (clerical ? "Likely transcription error. " : "") + "By the filing's own numbers, " + problems.join("; ") + "." + (ctxNote ? " " + ctxNote : ""),
      exhibits: ex,
      tolerance: "± 1 token; ± 0.05 points",
      note: ctxNote ? "The issuer's docs are context for the likely cause. The ruling rests on the filing's own numbers." : undefined,
      delta: amounts.length === rows.length && total ? { tokens: amounts.reduce((s, x) => s + x, 0) - total, usd: usd(amounts.reduce((s, x) => s + x, 0) - total, ctx) } : undefined,
    });
  },
};

/** "Probable cause" from the issuer's docs: omitted buckets, and rows the docs state differently. */
function docsContext(rows: AllocationRow[], total: number | null, gap: number, ctx: VerifyCtx, ex: Exhibit[]): string {
  const doc = ctx.context?.docs?.find((d) => d.buckets?.length);
  if (!doc) return "";
  ex.push({ source: "issuer-docs", label: `Issuer's docs: ${doc.title} (read ${fmtDate(doc.read)})`, url: doc.url, at: doc.read + "T00:00:00Z", excerpt: [...(doc.buckets ?? []).map((b) => `${b.label}: ${b.amount ? fmt(b.amount) : "—"}${b.percent !== undefined && b.percent !== null ? " (" + b.percent + "%)" : ""}`), ...(doc.quotes ?? []).map((q) => `"${q}"`)].join("\n") });
  const parts: string[] = [];
  if (gap > 0 && doc.explains?.length) {
    const ex2 = doc.explains.reduce((s, e) => s + e.amount, 0);
    const left = gap - ex2;
    parts.push(`The issuer's docs list ${doc.explains.map((e) => `${e.label} at ${fmt(e.amount)}`).join(" and ")}, which this filing omits; that leaves ${fmt(Math.max(0, left))} not explained by the filing or the docs.`);
  }
  // rows the docs state differently (matched by label words)
  const diffs: string[] = [];
  const fixed = rows.map((r) => ({ ...r }));
  for (const r of fixed) {
    const want = new Set(words(r.label, ctx));
    const d = (doc.buckets ?? []).find((b) => words(b.label, ctx).some((w) => want.has(w)) && words(b.label, ctx).length && words(r.label, ctx)[0] === words(b.label, ctx)[0]);
    if (!d) continue;
    const amtDiff = typeof d.amount === "number" && typeof r.amount === "number" && Math.abs(d.amount - r.amount) > 1;
    const pctDiff = typeof d.percent === "number" && typeof r.percent === "number" && Math.abs(d.percent - r.percent) > 0.05;
    if (amtDiff || pctDiff) {
      diffs.push(`${r.label}: filing ${r.amount ? fmt(r.amount) : "—"}${r.percent !== undefined && r.percent !== null ? ` (${r.percent}%)` : ""}, docs ${d.amount ? fmt(d.amount) : "—"}${d.percent !== undefined && d.percent !== null ? ` (${d.percent}%)` : ""}`);
      if (typeof d.amount === "number") r.amount = d.amount;
      if (typeof d.percent === "number") r.percent = d.percent;
    }
  }
  if (diffs.length) {
    const sum = fixed.every((r) => typeof r.amount === "number") ? fixed.reduce((s, r) => s + (r.amount ?? 0), 0) : null;
    const sp = fixed.every((r) => typeof r.percent === "number") ? fixed.reduce((s, r) => s + (r.percent ?? 0), 0) : null;
    const adds = (sum === null || !total || Math.abs(sum - total) <= 1) && (sp === null || Math.abs(sp - 100) <= 0.05);
    parts.push(`The issuer's docs state ${diffs.join("; ")}.${adds ? ` With the docs' figures the rows add up${sum && total ? ` to ${fmt(sum)}` : ""}${sp !== null ? " and 100%" : ""}, so a transcription error in the filing is the likely cause.` : ""}`);
  }
  return parts.join(" ");
}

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
    // eslint-disable-next-line no-new-func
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

const A303: VerifierDef = {
  code: "A-303",
  version: 1,
  family: "Arithmetic",
  title: "Terms stated twice",
  rule: "When two passages of the same filing state the same date or duration, they must agree. If they disagree, the filing doesn't add up by its own words. When one passage can be read two ways, the ruling says so and asks nothing.",
  tolerance: "same day; same number of months",
  sources: ["the filing's own words, two passages"],
  async run(c, ctx) {
    const v = c.values;
    const other = v.against;
    const said = v.date && v.otherDate ? `§${c.section} gives ${fmtDate(v.date)}; §${other?.section} gives ${fmtDate(v.otherDate)}.` : `§${c.section} gives ${nOf(v.months, "month")}; §${other?.section} gives ${nOf(v.otherMonths, "month")}.`;
    if (!other) return cant("Second passage missing", said);
    const ex = [filingExhibit(c, ctx), { source: "filing" as const, label: `Filing §${other.section} (the second passage)`, at: ctx.now.toISOString(), excerpt: other.quote }];
    const doc = ctx.context?.docs?.find((d) => d.vestingEnd);
    const docNote = doc ? ` The issuer's docs (${doc.title}, read ${fmtDate(doc.read)}) give ${fmtDate(doc.vestingEnd!)}.` : "";
    if (doc) ex.push({ source: "issuer-docs" as any, label: `Issuer's docs: ${doc.title}`, url: doc.url, at: doc.read + "T00:00:00Z", excerpt: (doc.quotes ?? []).join("\n") });
    const same = v.date && v.otherDate ? v.date === v.otherDate : v.months !== undefined && v.months === v.otherMonths;
    if (same) return draft("holds", { headline: "Both passages agree", said, shows: "The two passages state the same term.", exhibits: ex });
    if (v.approximate) return cant("The passages can be read two ways", said, ex, `Read one way the passages disagree (${v.months ?? fmtDate(v.date)} vs ${v.otherMonths ?? fmtDate(v.otherDate)}); read another they agree. The filing should say which it means.${docNote}`);
    // Show each passage up to and including its date, and let the filing's own "N years after TGE" say which date fits.
    const inner = v.date && v.otherDate ? selfCheck([c.quote, other.quote], [v.date, v.otherDate], ctx.tgeDate ?? null) : "";
    const passage = (q: string, iso?: string | null) => `"${aroundDate(q, iso)}"`;
    return draft("doesnt_add_up", {
      headline: v.date ? `Two end dates: ${fmtDate(v.date)} and ${fmtDate(v.otherDate)}` : `${v.months} vs ${nOf(v.otherMonths, "month")}`,
      said,
      shows: `By its own words the filing states this term twice, differently: §${c.section} ${passage(c.quote, v.date)} and §${other.section} ${passage(other.quote, v.otherDate)}.${inner}${docNote}`,
      exhibits: ex,
      note: docNote ? "The issuer's docs are context for which passage is right. The ruling rests on the filing's own words." : undefined,
    });
  },
};

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** The passage up to and including its written date (so the visible text always shows the date). */
export function aroundDate(q: string, iso?: string | null, width = 150): string {
  if (!iso) return q.length > width ? q.slice(0, width) + "…" : q;
  const [y, m, d] = iso.split("-").map(Number);
  const mon = MONTHS[m - 1];
  const re = new RegExp(`(${mon}\\s+0?${d},?\\s+${y}|0?${d}\\s+${mon},?\\s+${y}|${iso})`, "i");
  const hit = q.match(re);
  if (!hit || hit.index === undefined) return q.length > width ? q.slice(0, width) + "…" : q;
  const end = hit.index + hit[0].length;
  const start = Math.max(0, end - width);
  return (start > 0 ? "…" : "") + q.slice(start, end).replace(/^\S*\s/, start > 0 ? "" : "$&") + (end < q.length ? "…" : "");
}
const WORDNUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
/** A passage that also says "N years after TGE" (or "over months A-B") dates itself from the launch date. */
export function selfCheck(quotes: string[], dates: string[], tge: string | null): string {
  if (!tge) return "";
  for (const q of quotes) {
    const y = q.match(/\b(\d+|one|two|three|four|five|six)\s+years?\s+(?:after|from)\s+(?:the\s+)?TGE\b/i);
    const mo = q.match(/months?\s+\d+\s*[-–]\s*(\d+)/i);
    const months = y ? 12 * (Number(y[1]) || WORDNUM[y[1].toLowerCase()] || 0) : mo ? Number(mo[1]) : 0;
    if (!months) continue;
    const t = new Date(tge + "T00:00:00Z");
    t.setUTCMonth(t.getUTCMonth() + months);
    const implied = t.toISOString().slice(0, 10);
    const match = dates.find((x) => x === implied);
    if (!match) continue;
    const other = dates.find((x) => x !== match);
    return ` The filing's own words decide it: "${y ? y[0] : mo![0]}" counted from the launch date the filing gives (${fmtDate(tge)}) is ${fmtDate(implied)}, so ${other ? fmtDate(other) : "the other date"} is the likely typo.`;
  }
  return "";
}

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
    const v = { ...c.values };
    // Keep the issuer's own figure: a vested amount the reader left out is read back from the quote.
    if (!v.amount && v.grant) v.amount = numbersIn(c.quote).filter((x) => x > 1000 && Math.abs(x - v.grant!) > 1).sort((a, b) => b - a).find((x) => x < v.grant!) ?? null;
    const asOfWords = v.asOf ?? (c.quote.match(/\b(Q[1-4]\s+\d{4}|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/i)?.[1] ?? null);
    const said = `${v.amount ? fmt(v.amount) : "Part"} of ${v.grant ? fmt(v.grant) : "the grant"} had vested${asOfWords ? (v.asOf ? " by " : " as of ") + asOfWords : ""}.`;
    const start = v.startDate ?? ctx.tgeDate;
    if (!v.grant || !v.amount || !v.asOf || !v.vestMonths || !start) {
      const lack = [!v.grant && "the grant", !v.amount && "the vested amount", !v.asOf && "an exact date", !v.vestMonths && "the vesting length", !start && "the start date"].filter(Boolean) as string[];
      return cant(`Needs ${lack.slice(0, 2).join(" and ")} for this grant`, said, [], `To recompute the vested amount Sworn needs the grant, the vested amount, the date, the start and the vesting length for this statement; it lacks ${lack.join(", ")}. Terms stated elsewhere in the filing for other groups are not assumed to apply.`);
    }
    const asOf = v.asOf.length === 7 ? v.asOf + "-28" : v.asOf;
    const months = monthsBetween(start, asOf);
    const cliff = v.cliffMonths ?? 0;
    const a = months < cliff ? 0 : v.grant * Math.min(1, months / v.vestMonths);
    const b = v.grant * Math.min(1, Math.max(0, months - cliff) / v.vestMonths);
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const ex = [arith(`grant ${fmt(v.grant)}, start ${start}, cliff ${nOf(cliff, "month")}, vest ${nOf(v.vestMonths, "month")}\n${months.toFixed(2)} months to ${asOf}\nband ${fmt(lo)} – ${fmt(hi)}`, ctx, "Schedule recomputed")];
    if (v.amount >= lo * 0.99 && v.amount <= hi * 1.01) return draft("holds", { headline: `Inside the band ${fmtCompact(lo)}–${fmtCompact(hi)}`, said, shows: `The schedule gives ${fmt(lo)}–${fmt(hi)} vested by ${fmtDate(asOf)}.`, exhibits: ex, tolerance: "schedule band" });
    return cant(`Outside the band ${fmtCompact(lo)}–${fmtCompact(hi)}`, said, ex, `The schedule gives ${fmt(lo)}–${fmt(hi)} by ${fmtDate(asOf)}; grants made after launch could explain the difference.`);
  },
};

// ---------------------------------------------------------------- Market makers
/** The declared wallet the filing says loans to market makers are made from ("used for … MM loans"). */
function loanWallet(ctx: VerifyCtx): { role: string; address: string; sentence: string } | null {
  const norm = (s: string) => s.toLowerCase().replace(/\bops\b/g, "operations").replace(/\s+/g, " ");
  const wallets = ctx.claims.filter((x) => (x.type === "declared_wallet" || x.type === "declared_address") && x.values.address && x.values.address !== ctx.meta.mint);
  const LOAN = /\bloans?\b|\blent\b|\blending\b|market[- ]?mak|\bmm\b/i;
  for (const w of wallets) if (LOAN.test(`${w.values.role ?? ""} ${w.quote}`)) return { role: w.values.role ?? "declared wallet", address: w.values.address!, sentence: w.quote };
  const sentences = (ctx.text ?? "").replace(/\be\.g\./gi, "eg").replace(/\bi\.e\./gi, "ie").split(/(?<=[.!?])\s+|\n+/);
  for (const s of sentences) {
    if (!LOAN.test(s) || !/\bused for|\bfor\b|\bmade from|\bholds?\b/i.test(s)) continue;
    const n = norm(s);
    const hit = wallets
      .map((w) => ({ w, i: n.indexOf(norm(w.values.role ?? "@@")) }))
      .filter((x) => x.i >= 0)
      .sort((a, b) => a.i - b.i)[0];
    if (hit) return { role: hit.w.values.role ?? "declared wallet", address: hit.w.values.address!, sentence: s.trim().replace(/^§\S+\s*/, "") };
  }
  return null;
}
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
    const lent = v.amount ?? v.total ?? null;
    const months = v.termMonths ?? v.vestMonths ?? null;
    const terms = [lent ? fmt(lent) + " " + T(ctx) : "", v.percent !== undefined && v.percent !== null ? v.percent + "% of supply" : "", months ? `for ${nOf(months, "month")}` : ""].filter(Boolean).join(", ");
    const said = terms ? `${who} was lent ${terms}.` : `${who} has a market-making agreement; the filing gives no size for it.`;
    const total = ctx.claims.find((x) => x.type === "total_supply" && x.values.amount && CEILING.test(x.quote))?.values.amount ?? null;
    let note = "";
    if (v.percent && total) note = `${v.percent}% of ${fmtCompact(total)} = ${fmt((v.percent / 100) * total)} ${T(ctx)}.`;
    if (v.percent && v.amount && total) {
      const real = (v.amount / total) * 100;
      if (Math.abs(real - v.percent) > 0.05 && !/post-burn|at launch/i.test(c.quote))
        return draft("doesnt_add_up", { headline: `${fmt(v.amount)} is ${real.toFixed(3)}%, not ${v.percent}%`, said, shows: `${fmt(v.amount)} ${T(ctx)} is ${real.toFixed(3)}% of ${fmt(total)}.`, exhibits: [arith(note, ctx, "Loan size in tokens")] });
    }
    // The wallet the filing says the loans are made from, if it names one.
    const lw = loanWallet(ctx);
    if (lw) {
      const h = await holdingOf(lw.address, ctx);
      const supply = (await ctx.fx.mint(ctx.meta.mint)).info?.supply ?? null;
      const st = await walletStory(h, ctx, supply);
      const outs = st.rows.filter((r) => r.change < 0 && r.kind !== "burn" && !r.counterpartyDeclared);
      await nameRows(outs, ctx);
      const plain = outs.filter(isUndeclaredWallet).sort((a, b) => a.change - b.change);
      const sum = plain.reduce((s, r) => s - r.change, 0);
      const list = plain.slice(0, 3).map((r) => outWords(r, T(ctx))).join("; ");
      return cant(`Loan wallet declared (${lw.role}); loans not matched`, said, [...(note ? [arith(note, ctx, "Loan size in tokens")] : []), ...h.exhibits, ...st.exhibits.slice(-1)], `The filing names the ${lw.role} (${short(lw.address, 4)}) as the wallet used for market-maker loans: "${lw.sentence}" ${plain.length ? `Its history shows ${plain.length} outflow${plain.length === 1 ? "" : "s"} to wallets the filing doesn't declare, ${fmt(sum)} ${T(ctx)} in all${st.capped ? " within the history read" : ""}; the largest: ${list}.` : `Its history shows no outflow to a wallet the filing doesn't declare${st.capped ? " within the history read" : ""}.`} The filing gives no recipient, date or wallet for each loan, so the ${lent ? fmt(lent) + " " + T(ctx) : "loan"} can't be matched to these transfers.${note ? " " + note : ""}`);
    }
    return cant("No loan wallet declared", said, note ? [arith(note, ctx, "Loan size in tokens")] : [], note || undefined);
  },
};

// ---------------------------------------------------------------- Buybacks
const BUYBACK_WORDS = /buy ?-?back|bought back|repurchas|litterbox/i;

/** Venues whose fees fund a buyback, by Coingecko coin id: the Coingecko exchange ids and their fee range. */
const FEE_VENUES: Record<string, { id: string; label: string; feeLow: number; feeHigh: number; feeNote: string }[]> = {
  raydium: [
    { id: "raydium2", label: "Raydium (AMM v4 and CPMM)", feeLow: 0.0025, feeHigh: 0.01, feeNote: "AMM v4 and CPMM pools 0.25% to 1%" },
    { id: "raydium-clmm", label: "Raydium CLMM", feeLow: 0.0001, feeHigh: 0.0025, feeNote: "CLMM pools 0.01% to 0.25%" },
  ],
};

const B601: VerifierDef = {
  code: "B-601",
  version: 4,
  family: "Buybacks",
  title: "Buyback commitment",
  rule: "When the filing commits a share of a venue's fees to buybacks, Coingecko decides the size: the venue's 30-day volume (/exchanges/{id}/volume_chart, in BTC, priced in USD) × the fee range of its pools × the stated share gives the buybacks to expect, and the buyback wallet's 30-day inflows of the token (Coingecko transfers, priced at today's price) must fall within that range, 30% either side; outside it Doesn't add up and the issuer is asked how the share is applied. An inflow walk the page budget stopped is a lower bound and is never ruled short. Without a venue, the wallet's own trades and inflows over 30 days decide the direction only. A stated amount bought back to date must not exceed what the wallet holds.",
  tolerance: "within the fee range ± 30%; holdings ≥ amount bought back",
  sources: ["GET /exchanges/{id}/volume_chart?days=30", "GET /simple/price?ids=bitcoin", "GET /onchain/networks/solana/wallets/{address}/trades?token={mint}&from=&to=&cursor= (Analyst)", "GET /onchain/networks/solana/wallets/{address}/transfers?token={mint}&direction=in&from=&cursor=", "RPC getTokenAccountsByOwner"],
  async run(c, ctx) {
    const v = c.values;
    const said = v.amount ? `${fmt(v.amount)} ${T(ctx)} ${v.percent ? `(${v.percent}% of supply) ` : ""}bought back to date.` : `${v.percent ? v.percent + "% of revenue or fees" : "Revenue"} goes to ${T(ctx)} buybacks${v.termMonths ? " for " + v.termMonths + " months" : ""}.`;
    let addr = v.address ?? null;
    if (!addr) addr = ctx.claims.find((x) => (x.type === "declared_wallet" || x.type === "declared_address") && x.values.address && BUYBACK_WORDS.test((x.values.role ?? "") + " " + x.quote))?.values.address ?? null;
    if (!addr) return cant("No buyback wallet declared", said);
    const h = await holdingOf(addr, ctx);
    const ex: Exhibit[] = [...h.exhibits];
    const keys = new Set([addr, h.holder]);
    // The wallet's own trades of this token over 30 days (Coingecko wallet trades), every key it trades from
    const from = new Date(ctx.now.getTime() - 29 * 86400000).toISOString().slice(0, 10);
    const today = ctx.now.toISOString().slice(0, 10);
    const trs = [];
    for (const k of keys) trs.push(await ctx.fx.cgWalletTrades(k, { token: ctx.meta.mint, from, to: today }));
    const tr = { ok: trs.some((x) => x.ok), capped: trs.some((x) => x.capped) };
    const trades = trs.flatMap((x) => x.rows);
    const buys = trades.filter((x: any) => x.kind === "buy" || x.to_token_address === ctx.meta.mint);
    const buyUsd = buys.reduce((s: number, x: any) => s + Number(x.volume_in_usd ?? 0), 0);
    const buyTokens = buys.reduce((s: number, x: any) => s + Number(x.to_token_address === ctx.meta.mint ? x.to_token_amount : 0), 0);
    const lastBuy = [...buys].sort((a: any, b: any) => (a.block_timestamp < b.block_timestamp ? 1 : -1))[0];
    for (const x of trs) if (x.exhibits[0]) ex.push({ ...x.exhibits[0], label: `Trades sent by the buyback wallet, last 30 days (Coingecko): ${buys.length} buy${buys.length === 1 ? "" : "s"}` });
    // 30-day inflows
    const t = await ctx.fx.cgTransfersAll(h.holder, { token: ctx.meta.mint, direction: "in", from, to: ctx.now.toISOString().slice(0, 10) }, 40, 40);
    const rows = t.rows.filter((x: any) => x.direction === "in");
    const sum = rows.reduce((s: number, x: any) => s + Number(x.amount), 0);
    ex.push(...t.exhibits.slice(0, 2));
    const latest = rows.sort((a: any, b: any) => (a.block_timestamp < b.block_timestamp ? 1 : -1))[0];
    const flow = `${buys.length ? `Coingecko lists ${tr.capped ? "at least " : ""}${buys.length} ${T(ctx)} buy${buys.length === 1 ? "" : "s"} sent by the wallet since ${fmtDate(from)}${buyTokens ? `, ${fmt(buyTokens)} ${T(ctx)}` : ""} for ${fmtUsd(buyUsd)}; latest ${fmtDate(lastBuy.block_timestamp)}. ` : tr.ok ? `Coingecko lists no ${T(ctx)} trades sent by the wallet since ${fmtDate(from)} (a program may execute the buys for it). ` : ""}${rows.length ? `It received ${t.capped ? "at least " : ""}${fmt(sum)} ${T(ctx)} in ${rows.length} transfers since ${fmtDate(from)}${t.capped ? " (page budget reached)" : ""}; latest ${fmtDate(latest.block_timestamp)}.` : t.capped ? `The transfer walk hit its page budget before finding any ${T(ctx)} transfers into it.` : `Coingecko lists no ${T(ctx)} transfers into it since ${fmtDate(from)}.`}`;
    if (v.amount && h.balance !== null) {
      const okAmt = h.balance >= v.amount * 0.98;
      return draft(okAmt ? "holds" : "cant_check", {
        headline: okAmt ? `Wallet holds ${fmtCompact(h.balance)} ≥ ${fmtCompact(v.amount)} bought back` : `Wallet holds ${fmtCompact(h.balance)} < ${fmtCompact(v.amount)}`,
        said,
        shows: `The buyback wallet ${short(addr, 4)} holds ${fmt(h.balance)} ${T(ctx)} at slot ${fmtInt(h.slot)}, ${okAmt ? "consistent with" : "less than"} the ${fmt(v.amount)} stated as bought back. ${flow}`,
        note: okAmt ? undefined : "Bought-back tokens may have been burned or spent, so a lower balance is not ruled a difference.",
        exhibits: ex,
        slot: h.slot,
        tolerance: "holdings ≥ amount bought back",
      });
    }
    if (!t.ok && !rows.length && !tr.ok) return cant("Coingecko trades and transfers unavailable at this run", said, ex, t.error);
    // A share of a venue's fees: Coingecko's 30-day volume × the fee × the share gives the buybacks to expect.
    const venue = FEE_VENUES[ctx.meta.coingeckoId];
    if (venue && v.percent && ctx.priceUsd) {
      const btc = await ctx.fx.cgSimplePrice(["bitcoin"]);
      const btcUsd = Number(btc.data?.bitcoin?.usd ?? 0);
      let low = 0;
      let high = 0;
      const parts: string[] = [];
      let missing = false;
      for (const x of venue) {
        const r = await ctx.fx.cgExchangeVolume(x.id, 30);
        ex.push({ ...r.exhibit, label: `${x.label}: daily volume, last 30 days (Coingecko, BTC)` });
        const pts: [number, string][] = Array.isArray(r.data) ? r.data : [];
        if (!pts.length || !btcUsd) {
          missing = true;
          continue;
        }
        // the chart's last point is today so far; take the 30 complete days before it
        const days = pts.slice(-31, -1);
        const volUsd = days.reduce((s2, p) => s2 + Number(p[1]), 0) * btcUsd;
        low += volUsd * x.feeLow * (v.percent / 100);
        high += volUsd * x.feeHigh * (v.percent / 100);
        parts.push(`${x.label}: ${fmtUsd(volUsd)} traded over ${nOf(days.length, "day")}`);
      }
      if (btc.exhibit) ex.push({ ...btc.exhibit, label: "BTC price in USD (Coingecko), to convert exchange volume" });
      if (!missing && high > 0) {
        const inUsd = sum * ctx.priceUsd;
        const expect = `${fmtUsd(low)}${high > low * 1.01 ? `–${fmtUsd(high)}` : ""}`;
        const basis = `${parts.join("; ")}. At ${v.percent}% of fees (fee assumptions: ${venue.map((x) => x.feeNote).join("; ")}), that is ${expect} of buybacks in 30 days. The buyback wallet received ${t.capped ? "at least " : ""}${fmt(sum)} ${T(ctx)} (about ${fmtUsd(inUsd)} at today's ${fmtUsd(ctx.priceUsd)}) in the same 30 days.`;
        const within = inUsd >= low * 0.7 && inUsd <= high * 1.3;
        if (within)
          return draft("holds", { headline: `${fmtUsd(inUsd)} in vs ${expect} expected from fees`, said, shows: `${basis} ${flow}`, exhibits: ex, tolerance: "within the fee range, ± 30%", decidedBy: ["coingecko"] });
        if (inUsd < low * 0.7 && t.capped) return cant("Inflow walk not read in full", said, ex, `${basis} The transfer walk hit its page budget, so the inflow is a lower bound and is not ruled short.`);
        return draft("doesnt_add_up", {
          headline: `${fmtUsd(inUsd)} in vs ${expect} expected from fees`,
          said,
          shows: `${basis} ${flow} Explanation requested: how is the ${v.percent}% of fees turned into ${T(ctx)} buybacks, and do they reach this wallet?`,
          note: "The fee each pool charges is not on Coingecko; the ranges stated are assumptions, and the ruling allows 30% either side of them.",
          exhibits: ex,
          tolerance: "within the fee range, ± 30%",
          decidedBy: ["coingecko"],
        });
      }
    }
    // Receipts are not purchases: a wallet that only receives tokens could never buy and still hold them.
    if (!buys.length && rows.length)
      return cant(`${t.capped ? "≥ " : ""}${rows.length} inflows, no purchases seen`, said, ex, `Buyback wallet ${short(addr, 4)}: ${flow} Receiving tokens is not buying them, so the buyback claim is not ruled Holds without a purchase.`);
    if (buys.length) return draft("holds",{ headline: buys.length ? `${buys.length} buys (${fmtUsd(buyUsd)}) by the wallet in 30 days` : `${t.capped ? "≥ " : ""}${rows.length} inflows, ${fmtCompact(sum)} ${T(ctx)} in 30 days`, said, shows: `Buyback wallet ${short(addr, 4)}: ${flow} The rate itself can't be checked from the chain.`, exhibits: ex, tolerance: "≥ 1 buy or inflow in 30 days" });
    if (t.capped || tr.capped) return cant("Trade and transfer walk not read in full", said, ex, `Buyback wallet ${short(addr, 4)}: ${flow}`);
    if (c.commitment === "forward" || /ongoing|continu|automatic|programmatic|recurring/i.test(c.quote)) return draft("differs", { headline: "No buys or inflows in 30 days", said, shows: `Buyback wallet ${short(addr, 4)}: ${flow}`, exhibits: ex });
    return cant("Past programme; no inflows in 30 days", said, ex);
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
    const raw = await ctx.fx.raw(v.address);
    const dec = raw.bytes ? decodeSquadsMultisig(raw.bytes.toString("base64")) : null;
    if (!dec) return cant("Couldn't decode the multisig", said, okEx(raw.exhibit));
    const ok = dec.threshold === v.m && (!v.n || dec.voters === v.n);
    return draft(ok ? "holds" : "differs", {
      headline: `${dec.threshold} of ${dec.voters} voters on chain`,
      said,
      shows: `The Squads v4 account requires ${dec.threshold} approvals; ${dec.voters} of its ${dec.members} members have the vote permission (slot ${fmtInt(raw.slot)}).`,
      exhibits: okEx({ ...raw.exhibit, label: "Multisig account data" }),
      slot: raw.slot,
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
    const dated = !!c.values.asOf;
    if (c.values.amount && /holder/i.test(c.quote) && !c.values.percent) {
      const rel = (h.count - c.values.amount) / c.values.amount;
      if (Math.abs(rel) <= 0.05) return draft("holds", { headline: `${fmtInt(h.count)} holders now`, said, shows: `Coingecko counts ${fmtInt(h.count)} holders (${(rel * 100).toFixed(1)}% vs stated).`, exhibits: okEx(info.exhibit), tolerance: "5%" });
      return cant(`${fmtInt(h.count)} holders now`, said, okEx(info.exhibit), `Coingecko counts ${fmtInt(h.count)} holders (${(rel * 100).toFixed(1)}% vs stated). Holder counts move every day; the count on the ${dated ? "stated" : "filing"} date is not re-read.`);
    }
    const m = c.quote.match(/top\s*(10|20|40)/i);
    if (c.values.percent && m && m[1] === "10") {
      const cgPct = Number(h.distribution_percentage?.top_10);
      const rel = (cgPct - c.values.percent) / c.values.percent;
      if (Math.abs(rel) <= 0.05) return draft("holds", { headline: `Top 10 hold ${cgPct.toFixed(2)}%`, said, shows: `Coingecko: the top 10 holders hold ${cgPct.toFixed(2)}%.`, exhibits: okEx(info.exhibit), tolerance: "5%" });
      return cant(`Top 10 hold ${cgPct.toFixed(2)}% now`, said, okEx(info.exhibit), `Coingecko: the top 10 holders hold ${cgPct.toFixed(2)}% now; the share on the filing date is not re-read.`);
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

export const VERIFIERS: VerifierDef[] = [T001, T002, T003, S101, S102, S103, S104, S105, W201, W202, W203, W204, W205, A301, A302, A303, V401, M501, B601, G701, H451];
export const verifierByCode = (code: string) => VERIFIERS.find((v) => v.code === code);

const ROLE_ADDRESS = /authority|program|upgrade|config|distributor|signer|admin|council|programdata/i;
const ROLE_HOLDS = /treasury|budget|reserve|wallet|vesting|team|investor|foundation|dao|liquidity|ecosystem|community|buyback|operations|grant/i;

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
      if (ROLE_ADDRESS.test(role) && !ROLE_HOLDS.test(role)) return W205;
      return W201;
    case "declared_address":
      return W205;
    case "wallet_holding":
      return BUYBACK_WORDS.test(c.quote) && /bought back|repurchased/i.test(c.quote) && !c.values.addresses?.length ? B601 : W204;
    case "wallet_lock":
      return W202;
    case "allocation_table":
      return A301;
    case "arithmetic":
      return A302;
    case "term_conflict":
      return A303;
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
