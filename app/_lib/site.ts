import "server-only";
// Server-side view helpers for the site. Every figure here is read from data/public
// through lib/server/data; nothing is typed in by hand.
import { getFiling, getNotices, getRegister, getSeal, getHealth } from "@/lib/server/data";
import type { Block } from "@/lib/core/filing";
import type { Exhibit, Notice, Ruling, Verdict } from "@/lib/core/types";
import { short } from "@/lib/view/ui";
import type { BenchFiling, BenchCall } from "@/components/bench/types";
import type { PaletteItem } from "@/components/Palette";

export const VERDICT_ORDER: Verdict[] = ["differs", "breached", "doesnt_add_up", "changed", "holds", "cant_check"];
export const SEVERITY: Record<Verdict, number> = { differs: 0, breached: 0, doesnt_add_up: 1, changed: 2, holds: 3, cant_check: 4, under_review: 1 };

export const RULE_TITLES: Record<string, string> = {
  "T-001": "Mint identity",
  "T-002": "Mint authority",
  "T-003": "Freeze authority",
  "S-101": "Total or maximum supply",
  "S-102": "Circulating supply",
  "S-103": "Burn statement",
  "S-104": "Supply at launch",
  "S-105": "Unlock schedule against circulating supply",
  "W-201": "Declared wallet holds the token",
  "W-202": "Locked wallet hasn't moved",
  "W-203": "Wallet equals non-circulating supply",
  "W-204": "Wallet sum",
  "W-205": "Declared address and its role",
  "A-301": "Allocation sums",
  "A-302": "Stated arithmetic",
  "A-303": "Terms stated twice",
  "V-401": "Vested amount as of a date",
  "M-501": "Market-maker loan",
  "B-601": "Buyback commitment",
  "G-701": "Multisig threshold",
  "H-451": "Holder concentration",
};

/** The public address of the site. A constant (or SITE_URL), never read from the request, so pages stay static. */
export const SITE_URL = (process.env.SITE_URL || "https://sworn-three.vercel.app").replace(/\/$/, "");
export async function siteOrigin(): Promise<string> {
  return SITE_URL;
}

const DAY = 86_400_000;
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.length === 10 ? b + "T00:00:00Z" : b) - Date.parse(a.length === 10 ? a + "T00:00:00Z" : a)) / DAY);

/** Register-wide facts, computed once per request from the published files. */
export async function siteFacts() {
  const [reg, notices, seal, health] = await Promise.all([getRegister(), getNotices(), getSeal(), getHealth()]);
  const rows = reg.rows.filter((r) => !r.meta.demo);
  const counts: Record<Verdict, number> = { holds: 0, differs: 0, breached: 0, changed: 0, doesnt_add_up: 0, cant_check: 0, under_review: 0 };
  let explain = 0;
  let identity = 0;
  let existence = 0;
  let substantive = 0;
  const strip: Verdict[] = [];
  for (const r of rows) {
    if (!r.counts) continue;
    for (const [k, v] of Object.entries(r.counts)) counts[k as Verdict] += v;
    explain += r.explain ?? 0;
    identity += r.classes?.identity ?? 0;
    existence += r.classes?.existence ?? 0;
    substantive += r.classes?.substantiveHolds ?? r.counts.holds;
    strip.push(...r.strip);
  }
  const claims = Object.values(counts).reduce((a, b) => a + b, 0);
  const real = notices.filter((n) => !n.demo);
  const open = real.filter((n) => (n.status ?? "open") === "open");
  const withdrawn = real.filter((n) => n.status === "withdrawn");
  const findings = counts.differs + counts.breached + counts.doesnt_add_up + counts.changed;
  strip.sort((a, b) => SEVERITY[a] - SEVERITY[b]);
  return {
    at: reg.at,
    rows,
    filings: rows.length,
    ruled: rows.filter((r) => r.counts).length,
    claims,
    counts,
    identity,
    existence,
    substantive,
    findings,
    /** Published rulings that ask the issuer for an explanation. */
    explain,
    strip,
    notices,
    openNotices: open,
    withdrawnNotices: withdrawn,
    blockworks: rows.filter((r) => r.meta.authoredBy === "Blockworks").length,
    seal,
    health,
  };
}
export type SiteFacts = Awaited<ReturnType<typeof siteFacts>>;

/** Palette index: every filing on the register, plus the pages. */
export async function paletteItems(): Promise<PaletteItem[]> {
  const reg = await getRegister();
  return reg.rows
    .filter((r) => !r.meta.demo)
    .map((r) => {
      const c = r.counts;
      const find = c ? c.differs + c.breached + c.doesnt_add_up + c.changed + (c.under_review ?? 0) : 0;
      return {
        slug: r.meta.slug,
        issuer: r.meta.issuer,
        ticker: r.meta.ticker,
        mint: r.meta.mint,
        claims: r.strip.length,
        findings: find,
        strip: r.strip,
        note: c ? rowTally(r) : "Not ruled yet",
      };
    })
    .sort((a, b) => b.findings - a.findings || a.issuer.localeCompare(b.issuer));
}

/** A filing's tally in words: what asks for an explanation, what is under review, what changed, what holds. One wording on every page. */
export function rowTally(r: { counts: Record<Verdict, number> | null; explain?: number; review?: number }): string {
  const c = r.counts;
  if (!c) return "Not ruled yet";
  const parts: string[] = [];
  if (r.explain) parts.push(`${r.explain} to explain`);
  if (c.under_review) parts.push(`${c.under_review} under review`);
  if (c.changed) parts.push(`${c.changed} changed since filing, nothing asked`);
  parts.push(`${c.holds} hold`);
  if (!r.explain && !c.under_review) parts.push("nothing to explain");
  return parts.join(", ");
}

/** One line naming a call, the way it was made. */
export function callName(e: Exhibit): string {
  const isB58 = (s: unknown) => typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,90}$/.test(s);
  if (e.source === "solana-rpc") {
    if (!e.method) return (e.label.match(/^\S+( × \d+)?/) || [e.label])[0];
    const many = e.label.match(/× (\d+)/);
    const p = Array.isArray(e.params) ? e.params[0] : undefined;
    return `${e.method}${many ? " × " + many[1] : ""}${isB58(p) ? " " + short(p as string, 4) : ""}`;
  }
  if (e.source === "coingecko" && e.url) {
    try {
      const u = new URL(e.url);
      return u.pathname
        .replace(/^\/api\/v3\//, "")
        .split("/")
        .map((s) => (isB58(s) ? short(s, 4) : s))
        .join("/");
    } catch {
      return "coingecko";
    }
  }
  if (e.source === "arithmetic") return "sum as written in the filing";
  if (e.source === "filing") return "read the filing text";
  if (e.source === "issuer-docs") return "the issuer's own docs";
  return e.label;
}

const sect = (section?: string | null, sub?: string | null) => (section ? `§${section}${sub ? (sub.startsWith("(") ? sub : `(${sub})`) : ""}` : "");

/** The bench payload for one filing: rulings in document order with each call's recorded time. */
export async function benchFiling(slug: string): Promise<BenchFiling | null> {
  const f = await getFiling(slug);
  if (!f || !f.rulings || !f.claims) return null;
  const seal = await getSeal();
  const leaves = new Set((seal?.leaves ?? []).map((l) => l.rulingHash));
  const claimById = Object.fromEntries(f.claims.kept.map((c) => [c.id, c]));
  const at = new Map(f.claims.kept.map((c, i) => [c.id, i])); // the filing's own order: public ids carry no number
  const rulings = [...f.rulings.rulings].sort((a, b) => (at.get(a.claimId) ?? 1e6) - (at.get(b.claimId) ?? 1e6));
  return {
    slug,
    issuer: f.meta.issuer,
    ticker: f.meta.ticker,
    filedDate: f.meta.filedDate,
    framework: f.meta.framework,
    ttfVersion: f.meta.ttfVersion,
    authoredBy: f.meta.authoredBy ?? "Issuer",
    mint: f.meta.mint,
    sourceUrl: f.meta.sourceUrl,
    ruledAt: f.rulings.ruledAt,
    runId: f.rulings.runId,
    model: f.claims.model,
    inputTokens: f.claims.inputTokens ?? 0,
    outputTokens: f.claims.outputTokens ?? 0,
    struck: f.claims.struck.length,
    sealId: seal?.id ?? null,
    sealCluster: seal?.cluster ?? "devnet",
    demo: !!f.meta.demo,
    rulings: rulings.map((r) => {
      const c = claimById[r.claimId];
      const q = c?.quote ?? r.said;
      return {
        claimId: r.claimId,
        sect: sect(c?.section, c?.sub),
        quote: q.length > 240 ? q.slice(0, 237).replace(/\s+\S*$/, "") + " …" : q,
        rule: r.rule,
        ruleTitle: RULE_TITLES[r.rule] ?? r.rule,
        verdict: r.verdict,
        headline: r.headline,
        rulingHash: r.rulingHash ?? "",
        inSeal: !!r.rulingHash && leaves.has(r.rulingHash),
        calls: r.exhibits.map(
          (e): BenchCall => ({
            source: e.source,
            name: callName(e),
            ms: typeof e.ms === "number" ? e.ms : null,
            cached: !!e.cached,
            slot: e.slot ?? null,
            status: e.status ?? null,
          }),
        ),
      };
    }),
  };
}

/** The hero sheet: the issuer's own words for §7, §8, §11 and §12 of the Jito filing. */
export interface SheetBlock {
  kind: "h" | "sub" | "p" | "table";
  num?: string;
  text?: string;
  heads?: string[];
  rows?: string[][];
  mark?: number; // row index marked as the claim followed by the chapter
}
export function sheetFrom(blocks: Block[], sections: string[], markAddress?: string): SheetBlock[] {
  const out: SheetBlock[] = [];
  for (const s of sections) {
    const bs = blocks.filter((b) => b.section === s && !b.template);
    const h = blocks.find((b) => b.section === s && b.kind === "h3");
    if (!h) continue;
    const m = h.text.match(/^(\d+)\.\s*(.*)$/);
    out.push({ kind: "h", num: m ? m[1] : s, text: m ? m[2] : h.text });
    const tableRows = bs.filter((b) => b.kind === "row");
    const thead = blocks.find((b) => b.section === s && b.kind === "thead");
    const kvs = bs.filter((b) => b.kind === "li" && /^[^:]{3,40}:\s/.test(b.text));
    for (const b of bs) {
      if (b.kind === "h4") out.push({ kind: "sub", text: b.text });
      else if (b.kind === "p" && !/^Blockworks note/i.test(b.text)) out.push({ kind: "p", text: b.text.replace(/^a\.\)\s*/, "") });
    }
    if (tableRows.length && thead?.cells) {
      const keep = thead.cells.map((c, i) => ({ c, i })).filter(({ c }) => /function|chain|address|control/i.test(c));
      const rows = tableRows.map((r) => keep.map(({ i }) => (r.cells?.[i] ?? "").trim()));
      const mark = markAddress ? rows.findIndex((r) => r.some((c) => c.replace(/\s+/g, "") === markAddress)) : -1;
      out.push({ kind: "table", heads: keep.map(({ c }) => c.replace(/ Mechanism$/, "")), rows, mark: mark >= 0 ? mark : undefined });
    }
    if (kvs.length >= 4) {
      // "Key: value" list items, grouped into rows on the first key
      const first = kvs[0].text.split(":")[0];
      const heads: string[] = [];
      const rows: string[][] = [];
      for (const b of kvs) {
        const [k, ...v] = b.text.split(":");
        if (k === first) rows.push([]);
        if (rows.length === 1) heads.push(k.replace(/^Market Maker /, "").replace(/ Committed$/, "").replace(/ Name$/, "").replace(/^Term Duration$/, "Term"));
        rows[rows.length - 1]?.push(v.join(":").trim());
      }
      out.push({ kind: "table", heads, rows });
    }
  }
  return out;
}

/** The chapter's facts for one declared-wallet ruling, every figure computed from the ruling. */
export async function chapterData(slug: string, claimId: string) {
  const f = await getFiling(slug);
  const r = f?.rulings?.rulings.find((x) => x.claimId === claimId);
  const c = f?.claims?.kept.find((x) => x.id === claimId);
  if (!f || !r || !c) return null;
  const seal = await getSeal();
  const tl = [...(r.timeline ?? [])].sort((a, b) => a.at.localeCompare(b.at));
  const last = tl[tl.length - 1] ?? null;
  const peak = tl.reduce<(typeof tl)[number] | null>((m, t) => (!m || t.balanceAfter > m.balanceAfter ? t : m), null);
  const addr = c.values.address ?? "";
  const role = c.values.role ?? "";
  const filedAt = f.meta.filedDate + "T23:59:59Z";
  const lastDay = last ? daysBetween(last.at, f.meta.filedDate) : null;
  const emptyBeforeFiling = last && last.balanceAfter === 0 && lastDay !== null && lastDay > 0 ? lastDay : null;
  // emptied after the filing was dated: how long the filing's words still held
  const emptiedAfterFiling = last && last.balanceAfter === 0 && lastDay !== null && lastDay <= 0 ? -lastDay : null;
  // the balance on the day the filing is dated, from the rebuilt history (null when the history doesn't reach it)
  const before = tl.filter((t) => t.at <= filedAt);
  const firstAfter = tl.find((t) => t.at > filedAt);
  const balanceAtFiling = before.length ? before[before.length - 1].balanceAfter : firstAfter ? firstAfter.balanceAfter - firstAfter.change : null;
  const burned = tl.filter((t) => t.kind === "burn").reduce((s, t) => s - t.change, 0);
  return {
    issuer: f.meta.issuer,
    ticker: f.meta.ticker,
    slug,
    claimId,
    section: c.section,
    quote: c.quote,
    said: r.said,
    role,
    address: addr,
    filedDate: f.meta.filedDate,
    checkedAt: r.checkedAt,
    slot: r.slot ?? null,
    rule: r.rule,
    ruleTitle: RULE_TITLES[r.rule] ?? r.rule,
    verdict: r.verdict,
    headline: r.headline,
    rulingHash: r.rulingHash ?? "",
    inSeal: !!r.rulingHash && !!seal?.leaves.some((l) => l.rulingHash === r.rulingHash),
    exhibits: r.exhibits.map((e) => ({ source: e.source, label: e.label, name: callName(e), ms: e.ms ?? null, slot: e.slot ?? null, sha: e.sha256 ?? null, status: e.status ?? null, excerpt: e.source === "solana-rpc" && !e.sha256 ? e.excerpt ?? null : null })),
    peak: peak ? { at: peak.at, balance: peak.balanceAfter } : null,
    last: last ? { at: last.at, change: last.change, to: last.counterparty ?? null, toRole: last.counterpartyDeclared ?? null, burn: last.kind === "burn", balance: last.balanceAfter } : null,
    largest: tl.filter((t) => t.change < 0).sort((a, b) => a.change - b.change)[0] ?? null,
    emptyBeforeFiling,
    emptiedAfterFiling,
    balanceAtFiling,
    burned,
    explanationRequested: r.explanationRequested,
    filedToChecked: daysBetween(f.meta.filedDate, r.checkedAt),
    seal: seal ? { id: seal.id, root: seal.root, count: seal.count, tx: seal.tx ?? null, slot: seal.slot ?? null, cluster: seal.cluster, at: seal.at } : null,
    counts: f.rulings!.counts,
  };
}
export type ChapterData = NonNullable<Awaited<ReturnType<typeof chapterData>>>;

/** One real example per verdict, preferring the clearest ones the register has. */
export async function verdictExamples() {
  // a preferred example is used only while it still has that verdict; a withheld ruling never has one,
  // and no filing with a ruling under review is used as an example at all
  const prefer: Record<string, [string, string][]> = {
    holds: [["marinade", "marinade-c5f57b"]],
    differs: [],
    changed: [["marinade", "marinade-0f8197"]],
    doesnt_add_up: [],
    cant_check: [["marinade", "marinade-37b5e9"]],
  };
  const reg = await getRegister();
  const out: { verdict: Verdict; issuer: string; ticker: string; slug: string; claimId: string; sect: string; quote: string; headline: string; rule: string; calls: number }[] = [];
  for (const v of ["holds", "differs", "changed", "doesnt_add_up", "cant_check"] as Verdict[]) {
    let hit: { f: NonNullable<Awaited<ReturnType<typeof getFiling>>>; r: Ruling } | null = null;
    for (const [slug, id] of prefer[v] ?? []) {
      const f = await getFiling(slug);
      const r = f?.rulings?.rulings.find((x) => x.claimId === id && x.verdict === v);
      if (f && r) {
        hit = { f, r };
        break;
      }
    }
    if (!hit)
      for (const row of reg.rows) {
        if (!row.counts?.[v] || row.counts.under_review) continue; // a filing with a ruling under review is never a worked example
        const f = await getFiling(row.meta.slug);
        const r = f?.rulings?.rulings.find((x) => x.verdict === v);
        if (f && r) {
          hit = { f, r };
          break;
        }
      }
    if (!hit) continue;
    const c = hit.f.claims?.kept.find((x) => x.id === hit!.r.claimId);
    const q = c?.quote ?? hit.r.said;
    out.push({
      verdict: v,
      issuer: hit.f.meta.issuer,
      ticker: hit.f.meta.ticker,
      slug: hit.f.meta.slug,
      claimId: hit.r.claimId,
      sect: sect(c?.section, c?.sub),
      quote: q.length > 200 ? q.slice(0, 197).replace(/\s+\S*$/, "") + " …" : q,
      headline: hit.r.headline,
      rule: hit.r.rule,
      calls: hit.r.exhibits.length,
    });
  }
  return out;
}

export function noticeKindWord(n: Notice): string {
  if (n.underReview) return "Under review";
  if (n.status === "withdrawn") return "Withdrawn";
  if (n.status === "cured") return "Cured";
  return { differs: "Differs", breached: "Breached", doesnt_add_up: "Doesn't add up", changed: "Changed since filing" }[n.kind];
}

export async function healthLine() {
  const h = await getHealth();
  return h;
}
