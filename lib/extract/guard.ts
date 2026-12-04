// The guard: deterministic checks on every claim the reader returns (SPEC §3.2).
// 1 quote is verbatim in the filing · 2 every number/date in values is in the quote ·
// 3 addresses are valid 32-byte base58 and appear in the quote · 4 omission sweep ·
// 5 type sanity · 6 a percent carries its base in the quote (of supply / of revenue) and the
// token's own mint carries no other role · 7 nothing to check, or a duplicate of a kept claim.
import { compact, normalize, sectionText, type Block } from "../core/filing";
import { findAddresses, isPubkey } from "../core/address";
import { dateInText, numberInText } from "../core/numbers";
import type { Claim, ClaimValues, FilingMeta, GuardResult } from "../core/types";
import type { RawClaim } from "./reader";

const NUM_FIELDS: (keyof ClaimValues)[] = ["amount", "percent", "total", "grant", "tgeAmount", "cliffMonths", "vestMonths", "termMonths", "m", "n", "months", "otherMonths"];
const DATE_FIELDS: (keyof ClaimValues)[] = ["date", "asOf", "until", "startDate", "otherDate"];

/** Percent base written next to a percent in the quote: "supply", "revenue" or null. */
export function percentBase(quote: string, percent: number): "supply" | "revenue" | null {
  const q = normalize(quote);
  const re = /(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(%|percent)/gi;
  let m: RegExpExecArray | null;
  let found: "supply" | "revenue" | null = null;
  while ((m = re.exec(q))) {
    const v = Number(m[1].replace(/,/g, ""));
    if (Math.abs(v - percent) > Math.max(1e-9, Math.abs(percent) * 1e-4) && Math.abs(v / 100 - percent) > 1e-9) continue;
    const after = q.slice(m.index + m[0].length, m.index + m[0].length + 60).toLowerCase();
    const before = q.slice(Math.max(0, m.index - 50), m.index).toLowerCase();
    if (/^\s*(of\s+)?(the\s+)?(\$?[a-z]+\s+)?(total|circulating|initial|max(imum)?|genesis|token|fully diluted)?\s*(token\s+)?supply/.test(after) || /^\s*of\s+(the\s+)?(total|all)\b/.test(after)) return "supply";
    if (/^\s*(of\s+)?(the\s+)?(\w+\s+){0,2}(revenue|fees?|profits?|income|earnings|cash ?flow)/.test(after) || /(revenue|fees?|profits?|income|earnings)\s+(\w+\s+){0,3}$/.test(before)) found = "revenue";
  }
  return found;
}

const PERCENT_OF_SUPPLY_TYPES = new Set(["wallet_holding", "burn", "market_maker_loan", "holder_concentration", "unlock_schedule", "total_supply", "circulating_supply", "supply_at_launch"]);
const MINT_ROLE_TYPES = new Set(["mint_address", "mint_authority", "freeze_authority", "total_supply", "circulating_supply", "supply_at_launch", "burn", "allocation_table", "arithmetic", "unlock_schedule", "vesting_progress", "holder_concentration", "market_maker_loan", "buyback", "term_conflict"]);

/** Consecutive one-row allocation claims from the same section are one table. */
export function mergeAllocationRows(raw: RawClaim[]): RawClaim[] {
  const out: RawClaim[] = [];
  for (const r of raw) {
    const prev = out[out.length - 1];
    if (r.type === "allocation_table" && prev?.type === "allocation_table" && String(prev.section) === String(r.section) && (r.values?.rows?.length ?? 0) === 1 && ((prev.values?.rows?.length ?? 0) === 1 || (prev as any).parts)) {
      prev.values = { ...prev.values, rows: [...(prev.values.rows ?? []), ...(r.values.rows ?? [])] };
      (prev as any).parts = [...((prev as any).parts ?? [prev.quote]), r.quote];
      continue;
    }
    out.push({ ...r, values: { ...(r.values ?? {}) } });
  }
  return out;
}

export function guardClaims(meta: FilingMeta, blocks: Block[], rawIn: RawClaim[], source: "model" | "hand"): { kept: Claim[]; struck: Claim[] } {
  const kept: Claim[] = [];
  const struck: Claim[] = [];
  const answers = blocks.filter((b) => !b.template && b.section && b.section !== "attribution");
  const allCompact = answers.map((b) => compact(b.text)).join("");
  const raw = mergeAllocationRows(rawIn);
  const seen = new Map<string, string>();
  let n = 0;
  for (const r of raw) {
    const checks: GuardResult["checks"] = [];
    const quote = normalize(r.quote || "").replace(/^§\d+(\([a-z]\))?\s*/, "");
    let section = String(r.section ?? "").replace(/[^0-9]/g, "") || String(r.section ?? "");
    const q = compact(quote);

    // 1. quote in the cited section, else anywhere in the answers (section corrected)
    const secCompact = compact(sectionText(blocks, section));
    if (q.length >= 6 && secCompact.includes(q)) checks.push({ rule: "G1 quote is verbatim in the cited section", ok: true });
    else if (q.length >= 6 && allCompact.includes(q)) {
      const found = answers.find((b) => compact(b.text).includes(q)) ?? findSpanSection(answers, q);
      const fixed = found?.section ?? section;
      checks.push({ rule: "G1 quote is verbatim in the cited section", ok: true, note: `found in §${fixed}, cited as §${section}; section corrected` });
      section = fixed;
    } else checks.push({ rule: "G1 quote is verbatim in the cited section", ok: false, note: "not found in the filing text" });
    const parts: string[] | undefined = (r as any).parts;
    for (const part of parts?.slice(1) ?? []) {
      const pq = compact(normalize(part));
      if (!(pq.length >= 6 && allCompact.includes(pq))) checks.push({ rule: "G1 quote is verbatim in the cited section", ok: false, note: "a merged row's quote is not in the filing text" });
    }
    if (r.values?.against?.quote) {
      const aq = compact(normalize(r.values.against.quote));
      checks.push({ rule: "G1 quote is verbatim in the cited section", ok: aq.length >= 6 && allCompact.includes(aq), note: aq.length >= 6 && allCompact.includes(aq) ? "second passage verbatim too" : "the second passage is not in the filing text" });
    }

    // 2. numbers and dates in values must be written in the quote (or a merged part / second passage)
    const v = r.values ?? {};
    const numText = [quote, ...(parts ?? []), v.against?.quote ?? ""].join(" ");
    for (const f of NUM_FIELDS) {
      const val = v[f] as number | null | undefined;
      if (val === null || val === undefined) continue;
      let ok = numberInText(Number(val), numText);
      // month counts may be written in years ("three year linear unlock" = 36 months)
      if (!ok && /Months$/.test(String(f)) && Number(val) % 12 === 0) ok = numberInText(Number(val) / 12, numText) && /\byears?\b/i.test(numText);
      checks.push({ rule: "G2 every number is written in the quote", ok, note: ok ? undefined : `${String(f)} = ${val} is not in the quote` });
    }
    for (const row of v.rows ?? []) {
      for (const f of ["amount", "percent"] as const) {
        const val = row[f];
        if (val === null || val === undefined) continue;
        const ok = numberInText(Number(val), numText);
        if (!ok) checks.push({ rule: "G2 every number is written in the quote", ok, note: `row "${row.label}" ${f} = ${val} is not in the quote` });
      }
    }
    if (v.expression) {
      const nums = (v.expression.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
      const missing = nums.filter((x) => !numberInText(x, quote) && ![0, 1, 100].includes(x));
      checks.push({ rule: "G2 every number is written in the quote", ok: missing.length === 0, note: missing.length ? `expression uses ${missing.join(", ")} not in the quote` : undefined });
    }
    for (const f of DATE_FIELDS) {
      const val = v[f] as string | null | undefined;
      if (!val) continue;
      const ok = dateInText(String(val), f === "otherDate" ? v.against?.quote ?? "" : quote);
      checks.push({ rule: "G2 every date is written in the quote", ok, note: ok ? undefined : `${String(f)} = ${val} is not in the quote` });
    }

    // 3. addresses
    const writtenAs: Record<string, string> = {};
    const addrs = [v.address, ...(v.addresses ?? [])].filter(Boolean) as string[];
    const qNoSpace = quote.replace(/\s+/g, "");
    for (const a of addrs) {
      const valid = isPubkey(a);
      const inQuote = qNoSpace.includes(a);
      checks.push({ rule: "G3 address is a valid Solana address written in the quote", ok: valid && inQuote, note: !valid ? `${a} is not a 32-byte base58 address` : !inQuote ? `${a} is not in the quote` : undefined });
      if (valid && inQuote && !quote.includes(a)) {
        const f = findAddresses(quote, { cell: true }).find((x) => x.address === a);
        writtenAs[a] = f?.writtenAs ?? a;
      }
    }
    // types that need an address
    if (["mint_address", "declared_wallet", "declared_address", "wallet_lock"].includes(r.type) && addrs.length === 0)
      checks.push({ rule: "G3 address is a valid Solana address written in the quote", ok: false, note: "no address given for an address claim" });

    // 9. free-text labels (role, controller, counterparty, row labels) must be words of the quote
    //    or of its section heading, and at most 80 characters. A role picks the rule threshold
    //    (W-201) and the circulating set (C-102), so a role the filing never wrote must strike.
    const headingText = blocks.find((b) => b.kind === "h3" && b.section === section)?.text ?? "";
    // the quote, its section heading and the table row or paragraph it sits in (a role is often a sibling cell)
    const holder = answers.find((b) => compact(b.text).includes(q))?.text ?? "";
    const labelText = [quote, ...(parts ?? []), v.against?.quote ?? "", headingText, holder].join(" ");
    for (const f of ["role", "controller", "counterparty"] as const) {
      const val = v[f];
      if (typeof val !== "string" || !val) continue;
      // supply_at_launch's role is a fixed vocabulary the prompt asks for ("initial float" / "initial circulating")
      if (r.type === "supply_at_launch" && f === "role" && /^initial (float|circulating)$/i.test(val.trim())) continue;
      const cut = capLabel(val);
      if (cut !== val) (v as any)[f] = cut;
      const miss = wordsNotIn(cut, labelText);
      checks.push({ rule: "G9 a label is written in the quote", ok: miss.length === 0, note: miss.length ? `${f} "${cut}" uses ${miss.slice(0, 3).join(", ")}, which the quote does not say` : undefined });
    }
    if (v.rows) {
      for (const row of v.rows) {
        if (typeof row.label !== "string") continue;
        row.label = capLabel(row.label);
        const miss = wordsNotIn(row.label, labelText);
        if (miss.length) checks.push({ rule: "G9 a label is written in the quote", ok: false, note: `row label "${row.label}" uses ${miss.slice(0, 3).join(", ")}, which the quote does not say` });
      }
    }

    // 5. type sanity: the quote must say what the type claims, and token amounts must not be money
    const need = TYPE_WORDS[r.type];
    const heading = blocks.find((b) => b.kind === "h3" && b.section === section)?.text ?? "";
    if (need && !need.test(quote) && !need.test(heading)) checks.push({ rule: "G5 the quote says what the claim type says", ok: false, note: `a ${r.type.replace(/_/g, " ")} claim whose quote never says so` });
    if (TOKEN_AMOUNT_TYPES.has(r.type) && typeof v.amount === "number" && isMoney(v.amount, quote))
      checks.push({ rule: "G5 the quote says what the claim type says", ok: false, note: `${v.amount} is a dollar figure in the quote, not a token amount` });
    if ((r.type === "total_supply" || r.type === "circulating_supply") && typeof v.amount === "number" && /\(\s*\d+(\.\d+)?%\s+of\s+(the\s+)?total supply\)/i.test(quote) && !/\(\s*100%/.test(quote))
      checks.push({ rule: "G5 the quote says what the claim type says", ok: false, note: "the figure is a share of the total supply, not the supply itself" });

    // 6. a percent must carry its base in the quote, matching the claim type
    if (typeof v.percent === "number") {
      const b = percentBase(numText, v.percent);
      if (r.type === "buyback" && b !== "revenue")
        checks.push({ rule: "G6 a percent carries its base in the quote", ok: false, note: b === "supply" ? `${v.percent}% is a share of supply in the quote, not a share of revenue or fees` : `the quote doesn't say what ${v.percent}% is a share of` });
      else if (PERCENT_OF_SUPPLY_TYPES.has(r.type) && b === "revenue")
        checks.push({ rule: "G6 a percent carries its base in the quote", ok: false, note: `${v.percent}% is a share of revenue or fees in the quote, not of supply` });
    }
    // 6b. the token's own mint can't be a wallet, program or lock
    if (addrs.includes(meta.mint) && !MINT_ROLE_TYPES.has(r.type))
      checks.push({ rule: "G6 the token's own mint carries no other role", ok: false, note: `${meta.mint.slice(0, 6)}… is this token's mint, so it can't be "${v.role ?? r.type.replace(/_/g, " ")}"` });
    // 7. nothing to check
    if (r.type === "wallet_holding" && typeof v.amount !== "number" && typeof v.percent !== "number")
      checks.push({ rule: "G7 the claim has something to check", ok: false, note: "a holding with no amount and no percent" });
    if (r.type === "market_maker_loan" && typeof v.amount !== "number" && typeof v.percent !== "number" && !v.counterparty)
      checks.push({ rule: "G7 the claim has something to check", ok: false, note: "a loan with no counterparty, amount or percent" });
    if (r.type === "allocation_table" && !(v.rows ?? []).some((x) => typeof x.amount === "number" || typeof x.percent === "number"))
      checks.push({ rule: "G7 the claim has something to check", ok: false, note: "an allocation with no amounts or percentages" });
    // 7b. duplicates of a kept claim (same type and values)
    // a term conflict is the same finding whichever passage comes first
    const dupKey =
      r.type === "term_conflict"
        ? r.type + "|" + [v.date, v.otherDate].filter(Boolean).sort().join(",") + "|" + [v.months, v.otherMonths].filter((x) => x !== undefined && x !== null).sort().join(",")
        : r.type + "|" + JSON.stringify(sortKeys(cleanValues(v)));
    const dupOf = seen.get(dupKey);
    if (dupOf) checks.push({ rule: "G7 not a duplicate", ok: false, note: "same type and values as an earlier claim in this filing" });

    const ok = checks.every((c) => c.ok);
    const id = `${meta.slug}-c${String(++n).padStart(2, "0")}`;
    if (ok) seen.set(dupKey, id);
    const claim: Claim = {
      id,
      filingId: meta.filingId,
      slug: meta.slug,
      section,
      sub: r.sub ?? null,
      quote,
      type: r.type,
      subject: v.role ?? v.counterparty ?? null,
      values: cleanValues(v),
      commitment: r.commitment === "forward" ? "forward" : "state",
      source: (r as any).source === "hand" ? "hand" : source,
      guard: { status: ok ? "kept" : "struck", checks },
      writtenAs: Object.keys(writtenAs).length ? writtenAs : undefined,
      parts: parts && parts.length > 1 ? parts.map((x) => normalize(x)) : undefined,
    };
    (ok ? kept : struck).push(claim);
  }

  // 4. omission sweep: every address in the filing must be covered by a kept claim
  const covered = new Set<string>();
  for (const c of kept) for (const a of [c.values.address, ...(c.values.addresses ?? [])]) if (a) covered.add(a);
  for (const b of answers) {
    const found = b.kind === "row" || b.kind === "thead" ? (b.cells ?? []).flatMap((cell) => findAddresses(cell, { cell: true })) : findAddresses(b.text);
    for (const f of found) {
      if (covered.has(f.address)) continue;
      covered.add(f.address);
      const role = b.kind === "row" ? (b.cells ?? []).filter((c) => c && !c.replace(/\s/g, "").includes(f.address) && !/^https?:/i.test(c)).slice(0, 2).join(" · ") : null;
      const isMint = f.address === meta.mint;
      kept.push({
        id: `${meta.slug}-c${String(++n).padStart(2, "0")}`,
        filingId: meta.filingId,
        slug: meta.slug,
        section: b.section ?? "",
        sub: b.sub,
        quote: b.text.length <= 300 ? b.text : windowAround(b.text, f.writtenAs),
        type: isMint ? "mint_address" : "declared_address",
        subject: role,
        values: { address: f.address, role: role || null },
        commitment: "state",
        source: "rules",
        guard: { status: "kept", checks: [{ rule: "G4 omission sweep", ok: true, note: "found by rules, missed by the reader" }] },
        writtenAs: f.writtenAs !== f.address ? { [f.address]: f.writtenAs } : undefined,
      });
    }
  }
  return { kept, struck };
}

const TYPE_WORDS: Partial<Record<string, RegExp>> = {
  mint_authority: /mint/i,
  freeze_authority: /freez/i,
  burn: /burn|burnt|incinerat|destroy/i,
  buyback: /buy ?-?back|repurchas|acquire|accumulat|bought/i,
  market_maker_loan: /market.?mak|\bloan|\bMMs?\b|liquidity provider/i,
  vesting_progress: /vest|unlock|cliff/i,
  wallet_lock: /lock/i,
  multisig_threshold: /multisig|\d+\s*-?\s*of\s*-?\s*\d+|signer|approval|council|threshold|supermajority/i,
  circulating_supply: /circulat|float|outstanding/i,
  holder_concentration: /holder/i,
  term_conflict: /vest|unlock|cliff|year|month|20\d\d/i,
};
const TOKEN_AMOUNT_TYPES = new Set(["total_supply", "circulating_supply", "supply_at_launch", "burn", "wallet_holding", "vesting_progress"]);

/** Is every written occurrence of the value a dollar amount ("$120M", "$1.2 billion")? */
function isMoney(value: number, quote: string): boolean {
  const re = /(\$\s?)?(\d[\d,]*(?:\.\d+)?)\s*(trillion|billion|million|thousand|mm|bn|[kmbt])?(?![a-z])/gi;
  let m: RegExpExecArray | null;
  let seen = false;
  let allMoney = true;
  const scale: Record<string, number> = { trillion: 1e12, billion: 1e9, million: 1e6, thousand: 1e3, mm: 1e6, bn: 1e9, k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
  while ((m = re.exec(quote))) {
    const base = Number(m[2].replace(/,/g, ""));
    const s = m[3] ? scale[m[3].toLowerCase()] ?? 1 : 1;
    const hit = [base, base * s].some((x) => Math.abs(x - value) <= Math.abs(value) * 1e-4);
    if (!hit) continue;
    seen = true;
    if (!m[1]) allMoney = false;
  }
  return seen && allMoney;
}

function findSpanSection(blocks: Block[], q: string): Block | undefined {
  // a quote spanning blocks: find the block where it starts
  for (let i = 0; i < blocks.length; i++) {
    let acc = "";
    for (let j = i; j < Math.min(blocks.length, i + 30); j++) {
      acc += compact(blocks[j].text);
      if (acc.includes(q)) return blocks[i];
    }
  }
  return undefined;
}

function windowAround(text: string, needle: string): string {
  const i = text.indexOf(needle);
  if (i < 0) return text.slice(0, 300);
  const start = Math.max(0, i - 120);
  return text.slice(start, start + 300);
}

function sortKeys(o: any): any {
  if (Array.isArray(o)) return o.map(sortKeys);
  if (o && typeof o === "object") return Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortKeys(o[k])]));
  return o;
}

function cleanValues(v: ClaimValues): ClaimValues {
  const out: ClaimValues = {};
  for (const [k, val] of Object.entries(v)) {
    if (val === null || val === undefined || val === "") continue;
    if (Array.isArray(val) && val.length === 0) continue;
    (out as any)[k] = val;
  }
  return out;
}

/**
 * G8, applied at examination time: a vesting schedule with no amount, cliff or length says
 * nothing checkable ("Schedule: vesting."), and the same statement read twice in one section
 * is ruled once. Both are struck with the reason, never silently dropped.
 */
export function postGuard(kept: Claim[]): { kept: Claim[]; struck: Claim[] } {
  const out: Claim[] = [];
  const struck: Claim[] = [];
  const seen = new Map<string, string>();
  for (const c of kept) {
    const v = c.values ?? {};
    // a total alone is not a schedule: with no launch amount, cliff or length nothing can be computed
    if (c.type === "unlock_schedule" && !v.tgeAmount && !v.cliffMonths && !v.vestMonths) {
      struck.push({ ...c, guard: { status: "struck", checks: [...(c.guard?.checks ?? []), { rule: "G8 a schedule must state a launch amount, a cliff or a length", ok: false, note: "The reader found no launch amount, cliff or length in it, so nothing can be computed." }] } });
      continue;
    }
    const key = `${c.type}|${c.section}|${JSON.stringify(v)}`;
    const first = seen.get(key);
    if (first) {
      struck.push({ ...c, guard: { status: "struck", checks: [...(c.guard?.checks ?? []), { rule: "G8 one statement is ruled once", ok: false, note: `Same values in the same section as ${first}.` }] } });
      continue;
    }
    seen.set(key, c.id);
    out.push(c);
  }
  return { kept: out, struck };
}

/** A label is at most 80 characters, cut at a word boundary. */
export const LABEL_MAX = 80;
export function capLabel(x: string): string {
  const t = x.replace(/\s+/g, " ").trim();
  if (t.length <= LABEL_MAX) return t;
  const cut = t.slice(0, LABEL_MAX);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 20)).trim();
}

const STOP = new Set(["the", "and", "of", "for", "to", "a", "an", "in", "on", "by", "or", "&"]);
const stem = (w: string) => w.replace(/(ies|es|s)$/, "").slice(0, 6);

/** Words of a label that appear nowhere in the text (case, plurals and punctuation ignored). */
export function wordsNotIn(label: string, text: string): string[] {
  const have = new Set((normalize(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(stem));
  const joined = normalize(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  return (normalize(label).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !STOP.has(w) && !have.has(stem(w)) && !joined.includes(w));
}
