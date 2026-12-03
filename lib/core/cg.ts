// Coingecko Pro client. Server-only by convention: never import from a client component.
// The web app imports it through lib/server/cg.ts, which adds `import "server-only"`.
import { Gate, TtlCache, sleep } from "./gate";
import { sha256Hex } from "./hash";
import { CG_BASE, env } from "./env";
import { checkDeadline, fetchSignal } from "./deadline";
import type { Exhibit } from "./types";

export interface CgResult<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
  exhibit: Exhibit;
  error?: string; // one plain sentence
}

export interface CgCallRecord {
  path: string;
  status: number;
  ms: number;
  cached: boolean;
  credits: number;
  sha256?: string;
  at: string;
}

type Listener = (r: CgCallRecord) => void;

// ≤ 4 in flight, ≥ 150 ms between starts (≤ 400 rpm worst case).
const gate = new Gate(4, 150);
const memory = new TtlCache<{ status: number; body: string; at: string; ms: number }>(800);
const listeners: Listener[] = [];
let creditsThisProcess = 0;

/** Optional persistent cache (the worker plugs in a file cache). */
export interface PersistentCache {
  get(key: string): { status: number; body: string; at: string; ms: number; exp: number } | undefined;
  set(key: string, v: { status: number; body: string; at: string; ms: number; exp: number }): void;
}
let persistent: PersistentCache | null = null;
export function setPersistentCache(c: PersistentCache | null) {
  persistent = c;
}
export function onCgCall(fn: Listener) {
  listeners.push(fn);
}
export function cgCreditsUsed() {
  return creditsThisProcess;
}

/** TTL per endpoint family (SPEC §8.2). */
export function ttlFor(path: string): number {
  const min = Number(env("CG_CACHE_MIN_TTL_MS", "0")) || 0;
  let t = 5 * 60_000;
  if (path.startsWith("/coins/markets") || path.startsWith("/simple/price")) t = 60_000;
  else if (/\/coins\/[^/]+\/history/.test(path)) t = 365 * 24 * 3600_000;
  else if (path.includes("/supply_breakdown")) t = 6 * 3600_000;
  else if (path.includes("/top_holders")) t = 6 * 3600_000;
  else if (path.startsWith("/coins/list")) t = 24 * 3600_000;
  else if (path.includes("/market_chart/range")) {
    const to = Number(path.match(/[?&]to=(\d+)/)?.[1] ?? 0) * 1000;
    t = to && to < Date.now() - 2 * 86400_000 ? 365 * 24 * 3600_000 : 60 * 60_000;
  }
  else if (path.includes("/volume_chart")) t = 6 * 3600_000;
  else if (path.includes("/holders_chart")) t = 60 * 60_000;
  else if (path.includes("/transfers") || /\/wallets\/[^/]+\/trades/.test(path)) {
    const to = path.match(/[?&]to=(\d{4}-\d{2}-\d{2})/)?.[1];
    t = to && to < new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10) ? 365 * 24 * 3600_000 : 10 * 60_000;
  }
  else if (path.includes("/trades")) t = 2 * 60_000;
  else if (/\/tokens\/[^/]+\/info/.test(path)) t = 10 * 60_000;
  else if (path.includes("/onchain/wallets/")) t = 2 * 60_000;
  return Math.max(t, min);
}

function excerptOf(body: string): string {
  return body.length > 600 ? body.slice(0, 600) + "…" : body;
}

/**
 * GET a Coingecko Pro path (starting with "/"). Gate, cache, backoff on 429/5xx
 * (honours Retry-After up to 10 s), a timeout that grows on each retry (the transfers and trades
 * walks are slow: 20 s, then 30 s; other paths 10 s, then 20 s), stale-on-error.
 */
export async function cg<T = any>(path: string, label: string, opts: { fresh?: boolean } = {}): Promise<CgResult<T>> {
  const base = CG_BASE();
  const url = base + path;
  const keyFree = url; // the key travels in a header, never in the URL
  const k = url;
  const ttl = ttlFor(path);

  const fromCache = (e: { status: number; body: string; at: string; ms: number }, cached: boolean): CgResult<T> => {
    let data: any = null;
    try {
      data = JSON.parse(e.body);
    } catch {}
    const ok = e.status >= 200 && e.status < 300;
    return {
      ok,
      status: e.status,
      data: ok ? data : null,
      error: ok ? undefined : errorSentence(e.status),
      exhibit: {
        source: "coingecko",
        label,
        url: keyFree,
        status: e.status,
        ms: e.ms,
        at: e.at,
        sha256: sha256Hex(e.body),
        excerpt: excerptOf(e.body),
        cached,
      },
    };
  };

  if (!opts.fresh) {
    const m = memory.get(k);
    if (m) {
      emit({ path, status: m.status, ms: 0, cached: true, credits: 0, at: new Date().toISOString() });
      return fromCache(m, true);
    }
    const p = persistent?.get(k);
    if (p && p.exp > Date.now()) {
      memory.set(k, p, Math.min(ttl, p.exp - Date.now()));
      emit({ path, status: p.status, ms: 0, cached: true, credits: 0, at: new Date().toISOString() });
      return fromCache(p, true);
    }
  }

  // Per-run spend cap (the worker sets CG_RUN_CAP for each run from what is left of the month's
  // share): past it, nothing more is bought; a stale answer is served if there is one.
  const runCap = Number(env("CG_RUN_CAP", "0")) || 0;
  if (runCap > 0 && creditsThisProcess >= runCap) {
    const old = memory.stale(k) ?? persistent?.get(k);
    if (old) {
      const r = fromCache(old, true);
      r.error = `This run's Coingecko cap (${runCap} credits) is spent. Showing the response from ${old.at}.`;
      return r;
    }
    return { ok: false, status: 0, data: null, error: `This run's Coingecko cap (${runCap} credits) is spent; the check waits for the next run.`, exhibit: { source: "coingecko", label, url: keyFree, at: new Date().toISOString() } };
  }

  const key = env("COINGECKO_API_KEY");
  if (!key) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: "Coingecko key is not configured, so this check can't run here.",
      exhibit: { source: "coingecko", label, url: keyFree, at: new Date().toISOString() },
    };
  }

  let lastStatus = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    checkDeadline();
    const started = Date.now();
    let status = 0;
    let body = "";
    let retryAfter = 0;
    try {
      const res = await gate.run(() =>
        fetch(url, {
          headers: { [keyHeader(base)]: key, accept: "application/json" },
          signal: fetchSignal(timeoutFor(path, attempt)),
          cache: "no-store",
        }),
      );
      status = res.status;
      body = await res.text();
      retryAfter = Number(res.headers.get("retry-after") || 0);
    } catch (e) {
      checkDeadline();
      status = 0;
      body = "";
    }
    const ms = Date.now() - started;
    const at = new Date().toISOString();
    lastStatus = status;
    creditsThisProcess += status ? 1 : 0;
    emit({ path, status, ms, cached: false, credits: status ? 1 : 0, sha256: body ? sha256Hex(body) : undefined, at });

    if (status >= 200 && status < 300) {
      const entry = { status, body, at, ms };
      memory.set(k, entry, ttl);
      persistent?.set(k, { ...entry, exp: Date.now() + ttl });
      return fromCache(entry, false);
    }
    if (status === 404 || status === 400 || status === 401 || status === 403) {
      // Not retryable. Cache 404s briefly so a missing resource is not re-asked.
      const entry = { status, body, at, ms };
      if (status === 404) memory.set(k, entry, 10 * 60_000);
      return fromCache(entry, false);
    }
    const wait = status === 429 && retryAfter > 0 ? Math.min(retryAfter * 1000, 10_000) : 250 * 2 ** attempt + Math.random() * 200;
    if (status === 429 && retryAfter * 1000 > 10_000) break;
    await sleep(wait);
  }

  const stale = memory.stale(k) ?? persistent?.get(k);
  if (stale) {
    const r = fromCache(stale, true);
    r.error = errorSentence(lastStatus) + " Showing the response from " + stale.at + ".";
    return r;
  }
  return {
    ok: false,
    status: lastStatus,
    data: null,
    error: errorSentence(lastStatus),
    exhibit: { source: "coingecko", label, url: keyFree, status: lastStatus, at: new Date().toISOString() },
  };
}

/** The slow on-chain walks get longer; every path gets more time on each retry. */
export function timeoutFor(path: string, attempt: number): number {
  const slow = path.includes("/transfers") || path.includes("/trades") || path.includes("/market_chart") || path.includes("/top_holders");
  return slow ? (attempt === 0 ? 20_000 : 30_000) : attempt === 0 ? 10_000 : 20_000;
}

/** Pro keys go to pro-api.coingecko.com; Demo keys to api.coingecko.com with their own header. */
export function keyHeader(base: string): string {
  return /\/\/api\.coingecko\.com/.test(base) || env("COINGECKO_PLAN") === "demo" ? "x-cg-demo-api-key" : "x-cg-pro-api-key";
}
export const isDemoPlan = () => keyHeader(CG_BASE()) === "x-cg-demo-api-key";

function emit(r: CgCallRecord) {
  for (const l of listeners) {
    try {
      l(r);
    } catch {}
  }
}

function errorSentence(status: number): string {
  if (status === 0) return "Coingecko didn't answer in 8 s.";
  if (status === 429) return "Coingecko asked us to slow down (429).";
  if (status === 404) return "Coingecko has no record for this request (404).";
  if (status === 401 || status === 403) return isDemoPlan() ? "This check needs a paid Coingecko plan (Analyst or above); a Demo key can't call this endpoint (" + status + ")." : "Coingecko refused the key for this endpoint (" + status + ").";
  if (status >= 500) return "Coingecko had a server error (" + status + ").";
  return "Coingecko did not accept this request (" + status + ").";
}

// ---------- typed helpers for the endpoints Sworn uses (SPEC Appendix A) ----------

export interface TransferQuery {
  token?: string;
  direction?: "in" | "out";
  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD, never after today (UTC)
  cursor?: string;
}

/**
 * Split [from, to] into windows of at most 30 days, with `to` clamped to today (UTC).
 * Coingecko rejects ranges in the future and caps one request's range.
 */
export function transferWindows(from: string, to: string, now = new Date()): { from: string; to: string }[] {
  const today = now.toISOString().slice(0, 10);
  const end = to > today ? today : to;
  if (from > end) return [];
  const out: { from: string; to: string }[] = [];
  let a = new Date(from + "T00:00:00Z").getTime();
  const z = new Date(end + "T00:00:00Z").getTime();
  while (a <= z) {
    const b = Math.min(z, a + 29 * 86400_000);
    out.push({ from: new Date(a).toISOString().slice(0, 10), to: new Date(b).toISOString().slice(0, 10) });
    a = b + 86400_000;
  }
  return out;
}

export const cgPaths = {
  coin: (id: string) => `/coins/${id}?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false`,
  supplyBreakdown: (id: string) => `/coins/${id}/supply_breakdown`,
  history: (id: string, ddmmyyyy: string) => `/coins/${id}/history?date=${ddmmyyyy}&localization=false`,
  markets: (ids: string[]) => `/coins/markets?vs_currency=usd&ids=${ids.join(",")}&per_page=250`,
  simplePrice: (ids: string[]) => `/simple/price?ids=${ids.join(",")}&vs_currencies=usd`,
  tokenInfo: (mint: string) => `/onchain/networks/solana/tokens/${mint}/info`,
  topHolders: (mint: string) => `/onchain/networks/solana/tokens/${mint}/top_holders`,
  holdersChart: (mint: string, days = 30) => `/onchain/networks/solana/tokens/${mint}/holders_chart?days=${days}`,
  walletBalances: (addr: string) => `/onchain/wallets/${addr}/balances?networks=solana`,
  walletTransfers: (addr: string, q: TransferQuery = {}) => {
    const p = new URLSearchParams();
    if (q.token) p.set("token", q.token);
    if (q.direction) p.set("direction", q.direction);
    if (q.from) p.set("from", q.from);
    if (q.to) p.set("to", q.to);
    if (q.cursor) p.set("cursor", q.cursor);
    const s = p.toString();
    return `/onchain/networks/solana/wallets/${addr}/transfers${s ? "?" + s : ""}`;
  },
  /** Trades sent by one wallet (Analyst plan): from/to required together, at most 30 days. */
  walletTrades: (addr: string, q: { token?: string; from?: string; to?: string; cursor?: string } = {}) => {
    const p = new URLSearchParams();
    if (q.token) p.set("token", q.token);
    if (q.from) p.set("from", q.from);
    if (q.to) p.set("to", q.to);
    p.set("per_page", "300");
    if (q.cursor) p.set("cursor", q.cursor);
    return `/onchain/networks/solana/wallets/${addr}/trades?${p.toString()}`;
  },
  tokenTrades: (mint: string, minUsd?: number) => `/onchain/networks/solana/tokens/${mint}/trades${minUsd ? "?trade_volume_in_usd_greater_than=" + minUsd : ""}`,
  coinsListPlatforms: () => `/coins/list?include_platform=true`,
  /** Daily points over a range (unix seconds): the first days after a launch, when /history has no market cap. */
  marketChartRange: (id: string, from: number, to: number) => `/coins/${id}/market_chart/range?vs_currency=usd&from=${from}&to=${to}`,
  /** An exchange's daily volume in BTC over N days (B-601: the fees a buyback is a share of). */
  exchangeVolumeChart: (id: string, days: number) => `/exchanges/${id}/volume_chart?days=${days}`,
};

/** Public links for exhibits (never the API URL with a key; the API URL has none). */
export const coinPage = (id: string) => `https://www.coingecko.com/en/coins/${id}`;
export const gtTokenPage = (mint: string) => `https://www.geckoterminal.com/solana/tokens/${mint}`;
