import "server-only";
// View models for the home page and the shared UI fragments. Every figure is read from the
// published files through lib/server/data; nothing is typed in by hand. Runs at build or
// revalidation time only, never per visitor.
import { getFiling, getHeartbeat, getLog, getLogDays, getNotices, getRegister, getSeal } from "@/lib/server/data";
import { getStore } from "@/lib/core/store";
import { leafNode, proofFromNodes, sealNodes } from "@/lib/core/hash";
import type { Exhibit, LogEntry, Ruling, Verdict } from "@/lib/core/types";
import type { DemoRun } from "@/lib/core/demo";
import { endpointOf } from "@/lib/server/stats";
import { heroCase } from "./hero";
import { callName, RULE_TITLES, verdictExamples } from "./site";

/** Rulings in the order the filing states the claims (public ids carry no number); claims with no text of their own follow. */
const inDocumentOrder = (rulings: Ruling[], kept: { id: string }[]) => {
  const at = new Map(kept.map((c, i) => [c.id, i]));
  return [...rulings].sort((a, b) => (at.get(a.claimId) ?? 1e6) - (at.get(b.claimId) ?? 1e6));
};
const sect = (section?: string | null, sub?: string | null) => (section ? `§${section}${sub ? (sub.startsWith("(") ? sub : `(${sub})`) : ""}` : "");

export interface HeroRow {
  slug: string;
  issuer: string;
  ticker: string;
  counts: Record<Verdict, number> | null;
  strip: Verdict[];
  ruledAt: string;
  group: "explain" | "review" | "changed" | "clean";
}

export interface FeedItem {
  icon: "cube" | "gecko" | "flame" | "doc" | "gavel";
  title: string;
  sub: string;
  right: string;
}

export interface Featured {
  slug: string;
  claimId: string;
  sect: string;
  quote: string;
  verdict: Verdict;
  rule: string;
  ruleTitle: string;
  ruleVersion: number;
  headline: string;
  said: string;
  shows: string;
  note: string | null;
  tolerance: string | null;
  decidedBy: string[];
  checkedAt: string;
  slot: number | null;
  rulingHash: string;
  exhibits: number;
  index: number;
  of: number;
  issuer: string;
  ticker: string;
  filedDate: string;
  framework: string;
  ttfVersion: string;
  authoredBy: string;
  sourceUrl: string;
  model: string;
  /** "Filing says" against "Chain shows", as numbers when the rule measures one. */
  cmp: { kind: "num"; filed: number; now: number; filedSub: string; nowSub: string; leftPct: number; leftLabel: string; downLabel: string; dp: number } | { kind: "text" };
  price: { usd: number; delta: number | null } | null;
  feed: FeedItem[];
  proof: { index: number; steps: { side: string; hash: string }[] } | null;
  inSeal: boolean;
}

/** Everything the hero's app window shows. */
export async function heroWindow() {
  const kase = await heroCase();
  const [reg, seal, hb, latency, notices] = await Promise.all([getRegister(), getSeal(), getHeartbeat(), getStore().readJSON<any>("public", "demo/latency.json").catch(() => null), getNotices()]);
  const rows: HeroRow[] = reg.rows
    .filter((r) => !r.meta.demo)
    .map((r) => {
      const c = r.counts;
      const group: HeroRow["group"] = !c ? "clean" : r.explain ? "explain" : c.under_review ? "review" : c.changed ? "changed" : "clean";
      return { slug: r.meta.slug, issuer: r.meta.issuer, ticker: r.meta.ticker, counts: c, strip: r.strip, ruledAt: r.ruledAt ?? reg.at, group };
    });
  let featured: Featured | null = null;
  if (kase) {
    const f = await getFiling(kase.slug);
    if (f?.rulings && f.claims) {
      const rulings = inDocumentOrder(f.rulings.rulings, f.claims.kept);
      const pick = kase.claims.map((id) => rulings.find((r) => r.claimId === id)).filter(Boolean) as Ruling[];
      const r = pick.find((x) => x.rule === "S-101" && x.verdict !== "holds") ?? pick.find((x) => x.verdict !== "holds" && x.verdict !== "cant_check") ?? pick[0];
      if (r) featured = featuredFrom(f, r, rulings, seal);
    }
  }
  const watching = rows.filter((r) => r.group === "changed").slice(0, 4);
  const open = notices.filter((n) => !n.demo && (n.status ?? "open") === "open").length;
  return {
    kase,
    rows,
    featured,
    watching,
    filings: rows.length,
    openNotices: open,
    seal: seal ? { id: seal.id, root: seal.root, count: seal.count, tx: seal.tx ?? "", at: seal.at, cluster: seal.cluster } : null,
    latency: latency?.seal ? { n: latency.runs ?? latency.seal.n, sealMedian: latency.seal.median as number } : null,
    lastHourly: hb?.lastHourly?.at ? { at: hb.lastHourly.at as string, ms: (hb.lastHourly.ms as number) ?? null, filings: (hb.lastHourly.filings as number) ?? null } : null,
    watcherMode: (hb?.watcher?.mode as string) ?? null,
  };
}
export type HeroWindow = Awaited<ReturnType<typeof heroWindow>>;

function featuredFrom(f: NonNullable<Awaited<ReturnType<typeof getFiling>>>, r: Ruling, rulings: Ruling[], seal: Awaited<ReturnType<typeof getSeal>>): Featured {
  const c = f.claims!.kept.find((x) => x.id === r.claimId);
  const m = f.meta;
  const T = m.ticker;
  const supplyNow = f.rulings!.supplyNow ?? null;
  const priceUsd = f.rulings!.priceUsd ?? null;
  const fmt = (n: number, dp = 0) => n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const day = (iso: string) => new Date(iso.length === 10 ? iso + "T00:00:00Z" : iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  let cmp: Featured["cmp"] = { kind: "text" };
  if (r.rule === "S-101" && r.delta?.tokens != null && supplyNow) {
    const filed = supplyNow - r.delta.tokens;
    const left = (supplyNow / filed) * 100;
    cmp = { kind: "num", filed, now: supplyNow, filedSub: day(m.filedDate), nowSub: r.slot ? `slot ${fmt(r.slot)}` : day(r.checkedAt), leftPct: left, leftLabel: `${left.toFixed(1)}% remains`, downLabel: `supply ${r.delta.tokens < 0 ? "down" : "up"} ${fmt(Math.abs(r.delta.tokens), 2)}, ${Math.abs(r.delta.percent ?? 0).toFixed(2)}%`, dp: 2 };
  } else if (r.timeline?.length) {
    const tl = [...r.timeline].sort((a, b) => a.at.localeCompare(b.at));
    const filedAt = m.filedDate + "T23:59:59Z";
    const before = tl.filter((t) => t.at <= filedAt);
    const firstAfter = tl.find((t) => t.at > filedAt);
    const atFiling = before.length ? before[before.length - 1].balanceAfter : firstAfter ? firstAfter.balanceAfter - firstAfter.change : null;
    const now = tl[tl.length - 1].balanceAfter;
    if (atFiling) {
      const left = Math.max(0, Math.min(100, (now / atFiling) * 100));
      cmp = { kind: "num", filed: atFiling, now, filedSub: `held on ${day(m.filedDate)}`, nowSub: r.slot ? `slot ${fmt(r.slot)}` : day(r.checkedAt), leftPct: left, leftLabel: `${left.toFixed(1)}% remains`, downLabel: `balance ${now < atFiling ? "down" : "up"} ${fmt(Math.abs(atFiling - now), 2)}`, dp: 2 };
    }
  }
  // the evidence feed: the calls, then each burn with its date
  const feed: FeedItem[] = [];
  const burnText = [...r.shows.matchAll(/([\d,.]+) \w+ were burned on (\d+ \w+ \d{4}) \(tx ([^)]+)\)/g)].map((x) => ({ amt: x[1], on: x[2], tx: x[3] }));
  const burnsTl = (r.timeline ?? []).filter((t) => t.kind === "burn");
  let bi = 0;
  for (const e of r.exhibits) {
    if (/^Burn/i.test(e.label)) {
      const b = burnText[bi] ?? null;
      const t = burnsTl[bi] ?? null;
      bi++;
      const from = (e.label.match(/from (.+)$/) || [])[1] ?? "";
      feed.push({ icon: "flame", title: `Burn ${b ? b.amt : t ? fmt(Math.abs(t.change), 2) : ""} ${T}`.replace(/\s+/g, " "), sub: [b ? `tx ${b.tx}` : t ? `tx ${t.tx.slice(0, 6)}…${t.tx.slice(-6)}` : "", from].filter(Boolean).join(", "), right: b?.on ?? (t ? day(t.at) : e.ms ? `${fmt(e.ms)} ms` : "") });
      continue;
    }
    feed.push(feedItem(e, m.coingeckoId, m.mint, T, supplyNow, r.slot ?? null, fmt));
  }
  const leaves = sealNodes(seal);
  const i = r.rulingHash ? leaves.indexOf(leafNode(r.rulingHash)) : -1;
  return {
    slug: m.slug,
    claimId: r.claimId,
    sect: sect(c?.section, c?.sub),
    quote: c?.quote ?? r.said,
    verdict: r.verdict,
    rule: r.rule,
    ruleTitle: RULE_TITLES[r.rule] ?? r.rule,
    ruleVersion: r.ruleVersion,
    headline: r.headline,
    said: r.said,
    shows: r.shows,
    note: r.note ?? null,
    tolerance: r.tolerance ?? null,
    decidedBy: r.decidedBy ?? [],
    checkedAt: r.checkedAt,
    slot: r.slot ?? null,
    rulingHash: r.rulingHash ?? "",
    exhibits: r.exhibits.length,
    index: rulings.indexOf(r) + 1,
    of: rulings.length,
    issuer: m.issuer,
    ticker: T,
    filedDate: m.filedDate,
    framework: m.framework,
    ttfVersion: m.ttfVersion,
    authoredBy: m.authoredBy ?? "Issuer",
    sourceUrl: m.sourceUrl,
    model: f.claims!.model ?? "",
    cmp,
    price: priceUsd ? { usd: priceUsd, delta: r.delta?.usd ?? null } : null,
    feed: feed.slice(0, 5),
    proof: i >= 0 ? { index: i, steps: proofFromNodes(leaves, i) } : null,
    inSeal: i >= 0,
  };
}

function feedItem(e: Exhibit, cgId: string, mint: string, T: string, supplyNow: number | null, slot: number | null, fmt: (n: number, dp?: number) => string): FeedItem {
  const ms = e.ms != null ? `${fmt(e.ms)} ms` : e.cached ? "cached" : "";
  if (e.source === "coingecko") {
    const path = e.url ? callName(e) : "coingecko";
    return { icon: "gecko", title: `Coingecko ${e.label.charAt(0).toLowerCase()}${e.label.slice(1)}`, sub: `/${path.replace(/^\//, "")}`, right: ms };
  }
  if (e.source === "solana-rpc") {
    const what = e.label.replace(/\s*\(.*\)$/, "");
    const sub = e.method === "getAccountInfo" && /mint/i.test(e.label) && supplyNow ? `${e.method}, supply ${fmt(supplyNow, 2)} ${T}${slot ? `, slot ${fmt(slot)}` : ""}` : `${e.method ?? "rpc"}${e.slot ? `, slot ${fmt(e.slot)}` : ""}`;
    return { icon: "cube", title: `${what} read on Solana mainnet`, sub, right: ms };
  }
  if (e.source === "arithmetic") return { icon: "gavel", title: "Arithmetic on the filing's own rows", sub: e.label, right: "" };
  return { icon: "doc", title: e.label, sub: "the filing text", right: "" };
}

/** The agent's last pass over one filing, from the public log: read, extract, verify, rule, seal. */
export async function pipelineFor(slug: string) {
  const days = await getLogDays();
  const all: LogEntry[] = [];
  for (const d of days.slice(0, 3)) all.push(...(await getLog(d)));
  all.sort((a, b) => a.at.localeCompare(b.at));
  const last = <T,>(arr: T[], pred: (x: T) => boolean) => {
    for (let i = arr.length - 1; i >= 0; i--) if (pred(arr[i])) return arr[i];
    return null;
  };
  const rule = last(all, (l) => l.actor === "examiner" && l.subject === slug && /^ruled/.test(l.action));
  if (!rule) return null;
  const inRun = all.filter((l) => l.runId === rule.runId);
  const price = last(inRun, (l) => l.actor === "examiner" && /priced/.test(l.action));
  const seal = inRun.find((l) => l.actor === "notary" && l.at >= rule.at) ?? null;
  const read = last(all, (l) => l.actor === "clerk" && l.subject === slug && /stored/.test(l.action));
  const extract = last(all, (l) => l.actor === "reader" && l.subject === slug && /extracted/.test(l.action));
  const guard = last(all, (l) => l.actor === "guard" && l.subject === slug && /checked/.test(l.action));
  const pick = (l: LogEntry | null) => (l ? { at: l.at, action: l.action, outputs: l.outputs ?? "", calls: l.calls?.length ?? 0, credits: l.cost?.credits ?? 0, inputTokens: l.cost?.inputTokens ?? 0, outputTokens: l.cost?.outputTokens ?? 0, runId: l.runId } : null);
  // the tally the examiner wrote: "2 Holds, 4 Changed since filing, 6 Can't check · …"
  const tally: { v: Verdict; n: number }[] = [];
  for (const part of (rule.outputs ?? "").split(/ · |; /)[0].split(", ")) {
    const m = part.match(/^(\d+) (.+)$/);
    if (!m) continue;
    const w = m[2].toLowerCase();
    const v: Verdict | null = /hold/.test(w) ? "holds" : /changed/.test(w) ? "changed" : /can.t check/.test(w) ? "cant_check" : /differ/.test(w) ? "differs" : /add up/.test(w) ? "doesnt_add_up" : /breach/.test(w) ? "breached" : /review/.test(w) ? "under_review" : null;
    if (v) tally.push({ v, n: Number(m[1]) });
  }
  return { runId: rule.runId, read: pick(read), extract: pick(extract), guard: pick(guard), price: pick(price), rule: pick(rule), seal: pick(seal), tally };
}

/** Coingecko endpoints the agent called, with counts and latency, across the logged days. */
export async function coingeckoDepth() {
  const days = await getLogDays();
  const by = new Map<string, { endpoint: string; calls: number; cached: number; credits: number; ms: number[]; last: string; ok: number }>();
  let rpcCalls = 0;
  let rpcMs: number[] = [];
  for (const d of days) {
    for (const e of await getLog(d)) {
      for (const c of e.calls ?? []) {
        if (c.kind === "solana-rpc") {
          if (!c.cached) {
            rpcCalls++;
            if (typeof c.ms === "number") rpcMs.push(c.ms);
          }
          continue;
        }
        if (c.kind !== "coingecko") continue;
        const ep = endpointOf(c.kind, c.what);
        const row = by.get(ep) ?? { endpoint: ep, calls: 0, cached: 0, credits: 0, ms: [], last: "", ok: 0 };
        if (c.cached) row.cached++;
        else {
          row.calls++;
          row.credits += c.credits ?? 0;
          if (typeof c.ms === "number") row.ms.push(c.ms);
          if (c.status && c.status < 400) row.ok++;
        }
        if (e.at > row.last) row.last = e.at;
        by.set(ep, row);
      }
    }
  }
  const q = (a: number[], p: number) => {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y);
    return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
  };
  const rows = [...by.values()]
    .map((r) => ({ endpoint: r.endpoint, calls: r.calls, cached: r.cached, credits: r.credits, median: q(r.ms, 0.5), p90: q(r.ms, 0.9), last: r.last, ok: r.ok, what: ENDPOINT_JOB[r.endpoint] ?? null }))
    .sort((a, b) => b.calls + b.cached - (a.calls + a.cached));
  rpcMs = rpcMs.slice(-50000);
  return { rows, calls: rows.reduce((s, r) => s + r.calls, 0), cached: rows.reduce((s, r) => s + r.cached, 0), credits: rows.reduce((s, r) => s + r.credits, 0), rpcCalls, rpcMedian: q(rpcMs, 0.5), days: days.length };
}

/** What each Coingecko endpoint decides in a ruling. Keyed by the endpoint as the log normalises it. */
export const ENDPOINT_JOB: Record<string, string> = {
  "/simple/price": "Prices every token on the register in one call",
  "/coins/{id}": "Supply, platform and mint for each token (S-101, S-102)",
  "/coins/{id}/history": "Supply and price on a stated date, such as launch day (S-104)",
  "/coins/{id}/supply_breakdown": "Coingecko's non-circulating wallets against the declared ones",
  "/onchain/wallets/{address}/balances": "A declared wallet's balance, checked against the chain (W-201)",
  "/onchain/networks/solana/wallets/{address}/transfers": "Transfers out of a declared wallet since filing (W-201, W-202)",
  "/onchain/networks/solana/tokens/{address}/info": "The on-chain token record, through GeckoTerminal",
  "/onchain/networks/solana/tokens/{address}/top_holders": "Large holders the filing doesn't name",
  "/onchain/networks/solana/tokens/{address}/trades": "Trades in the token, for buyback claims (B-601)",
  "/onchain/networks/solana/wallets/{address}/trades": "A wallet's own trades, for buyback claims (B-601)",
};

/** The demonstration: the last runs and the measured latency. */
export async function demoFacts() {
  const st = getStore();
  const [runs, latency, token] = await Promise.all([
    st.readJSON<DemoRun[]>("public", "demo/runs.json").catch(() => null),
    st.readJSON<any>("public", "demo/latency.json").catch(() => null),
    st.readJSON<any>("public", "demo/token.json").catch(() => null),
  ]);
  // the worker's machine name is not published, as in /api/demo/status
  const pub = (runs ?? []).slice(0, 8).map((r) => ((r as { host?: string }).host ? { ...r, host: "worker" } : r));
  return { runs: pub, total: (runs ?? []).length, latency, token: token ? { mint: token.mint as string, supply: token.supply as number, label: token.label as string } : null };
}

/** Declared wallets across the register, for the watcher. */
export async function declaredWallets() {
  const dw = await getStore().readJSON<any>("public", "declared-wallets.json").catch(() => null);
  const rows: any[] = dw?.rows ?? [];
  return { wallets: rows.reduce((a, r) => a + (r.declared?.length ?? 0), 0), filings: rows.length };
}

/** One real example per verdict for the home page, with the demonstration token's breach for Breached. */
export async function verdictCards() {
  const [ex, notices] = await Promise.all([verdictExamples(), getNotices()]);
  const out: Record<string, { issuer: string; ticker: string; slug: string; claimId: string; sect: string; quote: string; headline: string; rule: string; calls: number; demo?: boolean; href: string }> = {};
  for (const e of ex) out[e.verdict] = { ...e, href: `/filings/${e.slug}#${e.claimId}` };
  const d = notices.find((n) => n.demo && n.kind === "breached");
  if (d)
    out.breached = {
      issuer: "EXHBT demo",
      ticker: "EXHBT",
      slug: d.slug,
      claimId: d.claimId,
      sect: d.section ? `§${d.section}` : "",
      quote: (d.quote ?? d.said).replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, (a) => `${a.slice(0, 4)}…${a.slice(-4)}`),
      headline: d.finding ?? d.shows,
      rule: d.rule,
      calls: 0,
      demo: true,
      href: `/notices/${d.id}`,
    };
  return out;
}
