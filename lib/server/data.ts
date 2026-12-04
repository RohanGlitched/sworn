import "server-only";
import { getStore } from "../core/store";
import type { Block } from "../core/filing";
import { NOTICE_FILES, publicView } from "../core/notices";
import { getDemoPublicIds, getPublicIds } from "../core/pubids";
import { countsOf, heldId, redactHeld, scrubEntry, scrubText, withheldRuling } from "../core/publication";
import type { Claim, FilingMeta, LogEntry, Notice, Ruling, RulingSet, Seal, Verdict } from "../core/types";
import { zeroCounts } from "../core/types";

export interface ClaimsFile {
  filingId: string;
  slug: string;
  extractedAt: string;
  reader: string;
  model: string;
  promptVersion: string;
  inputTokens?: number;
  outputTokens?: number;
  kept: Claim[];
  struck: Claim[];
  stats: { returned: number; kept: number; struck: number; sweep: number };
}

export interface RegisterRow {
  /** Rulings that ask the issuer for an explanation (published ones only). Computed here from the gated rulings. */
  explain?: number;
  /** Rulings withheld while their notice is under review. */
  review?: number;
  meta: FilingMeta & { authoredBy?: string };
  counts: RulingSet["counts"] | null;
  strip: RulingSet["rulings"][number]["verdict"][];
  ruledAt: string | null;
  claims: number;
  struck: number;
  hasWallets: boolean;
  openNotices: number;
  priceUsd: number | null;
  supplyNow: number | null;
  classes?: { substantiveHolds: number; identity: number; existence: number } | null;
  undeclaredHolders?: number;
}

const store = () => getStore();

export async function getIndex(): Promise<FilingMeta[]> {
  return (await store().readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
}
export async function getRegister(): Promise<{ at: string; rows: RegisterRow[] }> {
  const reg = (await store().readJSON<{ at: string; rows: RegisterRow[] }>("public", "register.json")) ?? { at: "", rows: [] };
  // counts and strips come from the gated rulings, so a withheld finding never shows in a tally
  const rows = await Promise.all(
    reg.rows.map(async (row) => {
      const set = row.meta?.filingId ? await getRulings(row.meta.filingId) : null;
      if (!set) return { ...row, counts: row.counts ? { ...zeroCounts(), ...row.counts } : null, explain: 0, review: 0 };
      return {
        ...row,
        counts: set.counts,
        strip: set.rulings.map((r) => r.verdict),
        explain: set.rulings.filter((r) => r.explanationRequested && r.verdict !== "under_review").length,
        review: set.counts.under_review ?? 0,
      };
    }),
  );
  return { at: reg.at, rows };
}
export async function getMeta(slug: string) {
  return store().readJSON<FilingMeta & { authoredBy?: string }>("public", `filings/${slug}/meta.json`);
}
export async function getBlocks(slug: string) {
  return (await store().readJSON<Block[]>("public", `filings/${slug}/blocks.json`)) ?? [];
}
export async function getClaims(filingId: string) {
  const c = await store().readJSON<ClaimsFile>("public", `claims/${filingId}.json`);
  if (!c) return c;
  // a held claim's id and text are not served: the site shows only how many are held
  const held = new Set((await withheldClaims()).filter((w) => w.filingId === filingId).map((w) => w.claimId));
  if (!held.size) return c;
  // a struck claim's note may name the held claim it duplicates: that id is never served
  return { ...c, kept: c.kept.filter((k: any) => !held.has(k.id)), struck: redactHeld(c.struck.filter((k: any) => !held.has(k.id)), [...held]) };
}
export async function getRulings(filingId: string): Promise<RulingSet | null> {
  const set = await store().readJSON<RulingSet>("public", `rulings/${filingId}.json`);
  if (!set) return null;
  return gateRulingSet(set, await reviewNotices());
}

// ---- the publication gate, once more on the way out ----
// The worker publishes withheld rulings as "under_review" (lib/core/publication.ts). This is the
// second lock: a ruling that says under_review is cut back to the projection whatever else it
// carries, and a finding on a filing that still has a notice under review with no withheld ruling
// to match it is withheld here, so no page, API or payload carries it.

const PROJECTION_KEYS = new Set(["claimId", "filingId", "slug", "rule", "ruleVersion", "verdict", "headline", "said", "shows", "explanationRequested", "exhibits", "checkedAt", "rulingHash", "withheld"]);

/** Claims whose notice is public (checked by hand, or withdrawn): never withheld by the fallback. */
const published = new Set<string>();

/** Under-review notice ids, by filing slug, oldest first. */
async function reviewNotices(): Promise<Map<string, string[]>> {
  const real = (await store().readJSON<Notice[]>(NOTICE_FILES.realPublic.area, NOTICE_FILES.realPublic.key)) ?? [];
  const m = new Map<string, string[]>();
  published.clear();
  for (const n of real.map(publicView)) {
    if (!n.underReview && n.claimId) published.add(n.claimId);
    if (!n.underReview) continue;
    m.set(n.slug, [...(m.get(n.slug) ?? []), n.id]);
  }
  for (const v of m.values()) v.sort();
  return m;
}

const asksForAnswer = (r: Ruling) => r.explanationRequested || r.verdict === "differs" || r.verdict === "breached" || r.verdict === "doesnt_add_up";

function clean(r: Ruling): Ruling {
  const notice = r.withheld?.notice ?? (r.headline.match(/N-\d{4}/)?.[0] ?? "");
  const p = withheldRuling(r, notice);
  for (const k of Object.keys(p)) if (!PROJECTION_KEYS.has(k)) delete (p as any)[k];
  return p;
}

export function gateRulingSet(set: RulingSet, review: Map<string, string[]>): RulingSet {
  const ids = review.get(set.slug) ?? [];
  let rulings = set.rulings.map((r) => (r.verdict === "under_review" ? clean(r) : r));
  const covered = new Set(rulings.filter((r) => r.verdict === "under_review").map((r) => r.withheld?.notice));
  const left = ids.filter((id) => !covered.has(id));
  if (left.length) {
    const num = (id: string) => Number(id.match(/c(\d+)$/)?.[1] ?? 0);
    const open = rulings.filter((r) => r.verdict !== "under_review" && asksForAnswer(r) && !published.has(r.claimId)).sort((a, b) => num(a.claimId) - num(b.claimId));
    const take = new Map<string, string>();
    // notices are numbered in the order their claims were ruled; when the counts agree, pair them in order
    open.forEach((r, i) => take.set(r.claimId, left[Math.min(i, left.length - 1)]));
    rulings = rulings.map((r) => (take.has(r.claimId) ? withheldRuling(r, take.get(r.claimId)!) : r));
  }
  const withheld = rulings.filter((r) => r.verdict === "under_review");
  if (!withheld.length) return { ...set, counts: { ...zeroCounts(), ...set.counts } };
  return { ...set, rulings, counts: countsOf(rulings) };
}

/** Claim ids withheld on a filing, for the history and the log. */
export async function withheldClaims(): Promise<{ claimId: string; headline: string; notice: string; slug: string; filingId: string }[]> {
  const idx = await getIndex();
  // The worker keeps the claims held right now in the private state area (state/held-now.json): the public rulings
  // carry only opaque ids, so this is the only way the site knows which claims (and which text) to leave out.
  const now = await store().readJSON<string[]>("state", "held-now.json").catch(() => null);
  if (now) {
    return now.map((id) => {
      const slug = id.replace(/-c\d+$/, "");
      return { claimId: getPublicIds()?.pub(id) ?? id, headline: "", notice: "", slug, filingId: idx.find((m) => m.slug === slug)?.filingId ?? "" };
    });
  }
  const out: { claimId: string; headline: string; notice: string; slug: string; filingId: string }[] = [];
  const review = await reviewNotices();
  for (const m of idx) {
    if (!review.has(m.slug)) continue;
    const raw = await store().readJSON<RulingSet>("public", `rulings/${m.filingId}.json`);
    if (!raw) continue;
    const gated = gateRulingSet(raw, review);
    gated.rulings.forEach((r, i) => {
      if (r.verdict !== "under_review") return;
      const orig = raw.rulings[i]; // the gate keeps the order: the stored row holds the real claim id
      out.push({ claimId: orig.claimId, headline: orig.verdict !== "under_review" ? orig.headline : "", notice: r.withheld?.notice ?? "", slug: m.slug, filingId: m.filingId });
    });
  }
  return out;
}
/**
 * Every notice, newest first: the real ones (a notice under review shows only that it exists)
 * and the demonstration ones (D-series).
 */
export async function getNotices(): Promise<Notice[]> {
  const [real, demo] = await Promise.all([
    store().readJSON<Notice[]>(NOTICE_FILES.realPublic.area, NOTICE_FILES.realPublic.key),
    store().readJSON<Notice[]>(NOTICE_FILES.demo.area, NOTICE_FILES.demo.key),
  ]);
  const all = [...(real ?? []).map(publicView), ...(demo ?? []).filter((n) => n.demo)];
  return all.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : a.id < b.id ? 1 : -1));
}
export async function getSeal(): Promise<Seal | null> {
  return store().readJSON<Seal>("public", "seals/latest.json");
}
/** One seal by id (public form: a held leaf is its node only), e.g. the seal a ruling's proof cites. */
export async function getSealById(id: string): Promise<Seal | null> {
  if (!/^S-\d{1,9}(?:-\d{1,3})?$/.test(id)) return null;
  const latest = await getSeal();
  if (latest?.id === id) return latest;
  return store().readJSON<Seal>("public", `seals/${id}.json`);
}
export async function getHealth(): Promise<Record<string, any>> {
  return (await store().readJSON<Record<string, any>>("public", "health.json")) ?? {};
}
export async function getHeartbeat(): Promise<Record<string, any> | null> {
  return store().readJSON<Record<string, any>>("public", "heartbeat.json");
}
export async function getEval(): Promise<any> {
  return store().readJSON<any>("public", "eval/extraction.json");
}
export async function getDiscovered(): Promise<{ at: string; total: number; inRegister: string[]; pending: string[] } | null> {
  return store().readJSON("public", "discovered.json");
}

export async function getLogDays(): Promise<string[]> {
  const keys = await store().list("public", "log");
  return keys.map((k) => k.replace(/^log\//, "").replace(/\.jsonl$/, "")).sort().reverse();
}
export async function getLog(day?: string): Promise<LogEntry[]> {
  const days = await getLogDays();
  const d = day ?? days[0];
  if (!d) return [];
  const text = (await store().readText("public", `log/${d}.jsonl`)) ?? "";
  const held = await withheldClaims();
  // the demonstration filing's claim ids are shown in their public form too (the register's are rewritten by the store)
  const demo = getDemoPublicIds();
  return text
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        const e = (demo ? demo.publicize(JSON.parse(l)) : JSON.parse(l)) as LogEntry;
        if (!held.length) return e;
        return scrubEntry({ ...e, reason: scrubText(e.reason, held) ?? e.reason }, held);
      } catch {
        return null;
      }
    })
    .filter(Boolean) as LogEntry[];
}

export async function getFiling(slug: string) {
  const meta = await getMeta(slug);
  if (!meta) return null;
  const [blocks, claims, rulings] = await Promise.all([getBlocks(slug), getClaims(meta.filingId), getRulings(meta.filingId)]);
  return { meta, blocks, claims, rulings };
}

/** Totals across the register (for the landing numbers). */
export async function getTotals() {
  const reg = await getRegister();
  const t = { filings: 0, claims: 0, holds: 0, differs: 0, breached: 0, changed: 0, doesnt_add_up: 0, cant_check: 0, struck: 0, substantiveHolds: 0, identity: 0, existence: 0 };
  for (const r of reg.rows) {
    t.filings++;
    t.struck += r.struck;
    if (!r.counts) continue;
    t.substantiveHolds += r.classes?.substantiveHolds ?? r.counts.holds;
    t.identity += r.classes?.identity ?? 0;
    t.existence += r.classes?.existence ?? 0;
    for (const [k, v] of Object.entries(r.counts)) (t as any)[k] += v;
    t.claims += Object.values(r.counts).reduce((s, x) => s + x, 0);
  }
  return t;
}

/** Earlier runs of a filing's rulings (verdicts and hashes only), newest first. */
export async function getHistory(filingId: string): Promise<{ ruledAt: string; verdicts: [string, string, string][] }[]> {
  const keys = await store().list("public", `rulings/history/${filingId}`);
  const held = new Set((await withheldClaims()).map((w) => w.claimId));
  const out = [];
  for (const k of keys.sort().reverse().slice(0, 20)) {
    const h = await store().readJSON<{ ruledAt: string; verdicts: [string, string, string][] }>("public", k);
    if (h) out.push({ ...h, verdicts: h.verdicts.map(([id, v, hash]) => (held.has(id) ? [heldId(hash), "under_review", hash] : [id, v, hash]) as [string, string, string]) });
  }
  return out;
}
