// The guard: deterministic checks on every claim the reader returns (SPEC §3.2).
// 1 quote is verbatim in the filing · 2 every number/date in values is in the quote ·
// 3 addresses are valid 32-byte base58 and appear in the quote · 4 omission sweep.
import { compact, normalize, sectionText, type Block } from "../core/filing";
import { findAddresses, isPubkey } from "../core/address";
import { dateInText, numberInText } from "../core/numbers";
import type { Claim, ClaimValues, FilingMeta, GuardResult } from "../core/types";
import type { RawClaim } from "./reader";

const NUM_FIELDS: (keyof ClaimValues)[] = ["amount", "percent", "total", "grant", "tgeAmount", "cliffMonths", "vestMonths", "termMonths", "m", "n"];
const DATE_FIELDS: (keyof ClaimValues)[] = ["date", "asOf", "until", "startDate"];

export function guardClaims(meta: FilingMeta, blocks: Block[], raw: RawClaim[], source: "model" | "hand"): { kept: Claim[]; struck: Claim[] } {
  const kept: Claim[] = [];
  const struck: Claim[] = [];
  const answers = blocks.filter((b) => !b.template && b.section && b.section !== "attribution");
  const allCompact = answers.map((b) => compact(b.text)).join("");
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

    // 2. numbers and dates in values must be written in the quote
    const v = r.values ?? {};
    for (const f of NUM_FIELDS) {
      const val = v[f] as number | null | undefined;
      if (val === null || val === undefined) continue;
      let ok = numberInText(Number(val), quote);
      // month counts may be written in years ("three year linear unlock" = 36 months)
      if (!ok && /Months$/.test(String(f)) && Number(val) % 12 === 0) ok = numberInText(Number(val) / 12, quote) && /\byears?\b/i.test(quote);
      checks.push({ rule: "G2 every number is written in the quote", ok, note: ok ? undefined : `${String(f)} = ${val} is not in the quote` });
    }
    for (const row of v.rows ?? []) {
      for (const f of ["amount", "percent"] as const) {
        const val = row[f];
        if (val === null || val === undefined) continue;
        const ok = numberInText(Number(val), quote);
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
      const ok = dateInText(String(val), quote);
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

    // 5. type sanity: the quote must say what the type claims, and token amounts must not be money
    const need = TYPE_WORDS[r.type];
    const heading = blocks.find((b) => b.kind === "h3" && b.section === section)?.text ?? "";
    if (need && !need.test(quote) && !need.test(heading)) checks.push({ rule: "G5 the quote says what the claim type says", ok: false, note: `a ${r.type.replace(/_/g, " ")} claim whose quote never says so` });
    if (TOKEN_AMOUNT_TYPES.has(r.type) && typeof v.amount === "number" && isMoney(v.amount, quote))
      checks.push({ rule: "G5 the quote says what the claim type says", ok: false, note: `${v.amount} is a dollar figure in the quote, not a token amount` });
    if ((r.type === "total_supply" || r.type === "circulating_supply") && typeof v.amount === "number" && /\(\s*\d+(\.\d+)?%\s+of\s+(the\s+)?total supply\)/i.test(quote) && !/\(\s*100%/.test(quote))
      checks.push({ rule: "G5 the quote says what the claim type says", ok: false, note: "the figure is a share of the total supply, not the supply itself" });

    const ok = checks.every((c) => c.ok);
    const id = `${meta.slug}-c${String(++n).padStart(2, "0")}`;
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
      source,
      guard: { status: ok ? "kept" : "struck", checks },
      writtenAs: Object.keys(writtenAs).length ? writtenAs : undefined,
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

function cleanValues(v: ClaimValues): ClaimValues {
  const out: ClaimValues = {};
  for (const [k, val] of Object.entries(v)) {
    if (val === null || val === undefined || val === "") continue;
    if (Array.isArray(val) && val.length === 0) continue;
    (out as any)[k] = val;
  }
  return out;
}
