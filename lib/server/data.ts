import "server-only";
import { getStore } from "../core/store";
import type { Block } from "../core/filing";
import { NOTICE_FILES, publicView } from "../core/notices";
import type { Claim, FilingMeta, LogEntry, Notice, RulingSet, Seal } from "../core/types";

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
  return (await store().readJSON<{ at: string; rows: RegisterRow[] }>("public", "register.json")) ?? { at: "", rows: [] };
}
export async function getMeta(slug: string) {
  return store().readJSON<FilingMeta & { authoredBy?: string }>("public", `filings/${slug}/meta.json`);
}
export async function getBlocks(slug: string) {
  return (await store().readJSON<Block[]>("public", `filings/${slug}/blocks.json`)) ?? [];
}
export async function getClaims(filingId: string) {
  return store().readJSON<ClaimsFile>("public", `claims/${filingId}.json`);
}
export async function getRulings(filingId: string) {
  return store().readJSON<RulingSet>("public", `rulings/${filingId}.json`);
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
  return text
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l) as LogEntry;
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
  const out = [];
  for (const k of keys.sort().reverse().slice(0, 20)) {
    const h = await store().readJSON<{ ruledAt: string; verdicts: [string, string, string][] }>("public", k);
    if (h) out.push(h);
  }
  return out;
}
