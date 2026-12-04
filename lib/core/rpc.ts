// Solana JSON-RPC client (mainnet reads). Gate + retries + exhibit records.
import { Gate, TtlCache, sleep } from "./gate";
import { sha256Hex } from "./hash";
import { SOLANA_RPC } from "./env";
import { checkDeadline, DeadlineError, fetchSignal } from "./deadline";
import type { Exhibit } from "./types";

export interface RpcResult<T = any> {
  ok: boolean;
  result: T | null;
  slot?: number;
  exhibit: Exhibit;
  error?: string;
}

export interface RpcCallRecord {
  method: string;
  ms: number;
  ok: boolean;
  cached: boolean;
  at: string;
  sha256?: string;
}

// Public RPC allows ~100 req / 10 s per IP. Stay well under: 3 in flight, 120 ms spacing.
const gate = new Gate(3, Number(process.env.RPC_SPACING_MS || 250));
// A second free public mainnet endpoint takes half of the reads (and every retry after a rate limit):
// the main one allows only about 4 calls a second per method and is shared by everything on the machine.
const FALLBACK_RPC = process.env.SOLANA_RPC_FALLBACK === "off" ? "" : process.env.SOLANA_RPC_FALLBACK || "https://solana-rpc.publicnode.com";
const gate2 = new Gate(3, Number(process.env.RPC_SPACING_MS || 250));
let rrCount = 0;
const cache = new TtlCache<{ body: string; at: string; ms: number }>(600);
// Confirmed transactions never change: a separate, larger cache so the hourly run re-reads none.
const txCache = new TtlCache<{ body: string; at: string; ms: number }>(1500);
const listeners: ((r: RpcCallRecord) => void)[] = [];
/** Drop cached RPC answers (the watcher re-reads the chain the moment an account changes). */
export function clearRpcCache() {
  cache.clear();
}
/** A cache that outlives the process for confirmed transactions (the worker keeps it on disk). */
let txDisk: { get: (k: string) => any; set: (k: string, v: any) => void } | null = null;
export function setPersistentTxCache(c: typeof txDisk) {
  txDisk = c;
}
/** Signature lists survive the process too, so a wallet's history is read once and only extended after that. */
let sigDisk: { get: (k: string) => any; set: (k: string, v: any) => void } | null = null;
export function setPersistentSigCache(c: typeof sigDisk) {
  sigDisk = c;
}
/**
 * A transaction the RPC returned nothing for (pruned, or not yet indexed) is remembered for a few
 * hours, on disk, so a wallet history with such gaps is not asked for them again at every run:
 * each missing one cost three more calls and several seconds of waiting, and a few hundred of
 * them kept a filing from ever finishing inside its time limit.
 */
const MISSING_TTL_MS = 24 * 3600_000;
// Only a transaction known to be more than an hour old may be remembered as "not returned": a fresh one
// the node has not seen yet must be asked for again.
const oldSigs = new Set<string>();
export function noteOldSig(sig: string, blockTime: number | null | undefined) {
  if (blockTime && Date.now() / 1000 - blockTime > 3600) oldSigs.add(sig);
}
export function txMissingRecently(sig: string): boolean {
  const d = txDisk?.get("null:" + sig);
  return !!d && Date.now() - d.at < MISSING_TTL_MS;
}
export function markTxMissing(sig: string) {
  txDisk?.set("null:" + sig, { at: Date.now() });
}
export function onRpcCall(fn: (r: RpcCallRecord) => void) {
  listeners.push(fn);
}

let idSeq = 1;

export async function rpc<T = any>(
  method: string,
  params: unknown[],
  label: string,
  opts: { ttlMs?: number; url?: string } = {},
): Promise<RpcResult<T>> {
  const endpoint = opts.url ?? SOLANA_RPC();
  // Only transaction reads are spread: the second node answers a signature list with an EMPTY list for
  // addresses that have history, which reads as "no history" (a false "Never held"). Lists always come
  // from the main node.
  const spread = !!FALLBACK_RPC && !opts.url && /mainnet/.test(endpoint) && method === "getTransaction";
  let usedEp = endpoint;
  const key = endpoint + "|" + method + "|" + JSON.stringify(params);
  const ttl = opts.ttlMs ?? 20_000;
  const mk = (body: string, at: string, ms: number, cached: boolean): RpcResult<T> => {
    let j: any = null;
    try {
      j = JSON.parse(body);
    } catch {}
    const err = j?.error ? String(j.error.message ?? "RPC error") : undefined;
    const result = j?.result ?? null;
    const slot = typeof result?.context?.slot === "number" ? result.context.slot : undefined;
    return {
      ok: !err && j !== null,
      result: err ? null : (result as T),
      slot,
      error: err ? "Solana RPC returned an error: " + err : undefined,
      exhibit: {
        source: "solana-rpc",
        label,
        method,
        params,
        url: publicRpcName(usedEp),
        ms,
        at,
        slot,
        sha256: sha256Hex(body),
        excerpt: body.length > 600 ? body.slice(0, 600) + "…" : body,
        cached,
      },
    };
  };
  const store = method === "getTransaction" ? txCache : cache;
  const diskKey = method === "getTransaction" ? String((params as unknown[])[0]) : null;
  if (ttl > 0 && diskKey && txDisk && !store.get(key)) {
    const d = txDisk.get(diskKey);
    if (d) store.set(key, d, ttl);
  }
  if (ttl > 0) {
    const c = store.get(key);
    if (c) {
      emit({ method, ms: 0, ok: true, cached: true, at: new Date().toISOString() });
      return mk(c.body, c.at, c.ms, true);
    }
  }
  if (method === "getTransaction" && oldSigs.has(String((params as unknown[])[0])) && txMissingRecently(String((params as unknown[])[0]))) {
    // asked for in the last day and answered "no such transaction" by both endpoints: not asked again now
    emit({ method, ms: 0, ok: true, cached: true, at: new Date().toISOString() });
    return mk('{"jsonrpc":"2.0","result":null,"id":0}', new Date().toISOString(), 0, true);
  }
  let lastErr = "";
  let triedBoth = false;
  let usedEpForce = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    checkDeadline();
    const started = Date.now();
    try {
      usedEp = usedEpForce || (spread && (rrCount++ + attempt) % 2 === 1 ? FALLBACK_RPC : endpoint);
      usedEpForce = "";
      const res = await (usedEp === endpoint ? gate : gate2).run(() =>
        fetch(usedEp, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: idSeq++, method, params }),
          signal: fetchSignal(10_000),
          cache: "no-store",
        }),
      );
      const body = await res.text();
      const ms = Date.now() - started;
      const at = new Date().toISOString();
      // the public RPC also answers "too many requests" inside a 200 body (JSON-RPC error 429 or -32005)
      const bodyBusy = /"error"\s*:\s*\{\s*"code"\s*:\s*(429|-32005|-32004|-32009)/.test(body.slice(0, 200));
      if (res.status === 429 || res.status >= 500 || bodyBusy) {
        lastErr = "Solana RPC status " + res.status;
        emit({ method, ms, ok: false, cached: false, at });
        await sleep(400 * 2 ** attempt + Math.random() * 300);
        continue;
      }
      emit({ method, ms, ok: true, cached: false, at, sha256: sha256Hex(body) });
      if (method === "getTransaction" && body.includes('"result":null')) {
        // this endpoint has no such transaction (public nodes keep limited history): ask the other one once
        if (spread && !triedBoth) {
          triedBoth = true;
          attempt--;
          rrCount += 1;
          usedEpForce = usedEp === endpoint ? FALLBACK_RPC : endpoint;
          continue;
        }
        if (oldSigs.has(String((params as unknown[])[0]))) markTxMissing(String((params as unknown[])[0]));
      }
      // an error answer (version not supported, rate limit, node behind) is never kept: only a real result is
      if (ttl > 0 && res.ok && !/^\s*\{\s*"jsonrpc"\s*:\s*"2.0"\s*,\s*"error"/.test(body.slice(0, 80)) && !/"error"\s*:\s*\{/.test(body.slice(0, 120)) && !(method === "getTransaction" && body.includes('"result":null'))) {
        store.set(key, { body, at, ms }, ttl);
        if (diskKey && txDisk) txDisk.set(diskKey, { body, at, ms });
      }
      return mk(body, at, ms, false);
    } catch (e) {
      checkDeadline();
      lastErr = "Solana RPC didn't answer in 10 s.";
      emit({ method, ms: Date.now() - started, ok: false, cached: false, at: new Date().toISOString() });
      await sleep(400 * 2 ** attempt);
    }
  }
  return {
    ok: false,
    result: null,
    error: lastErr || "Solana RPC failed.",
    exhibit: { source: "solana-rpc", label, method, params, url: publicRpcName(endpoint), at: new Date().toISOString() },
  };
}

function emit(r: RpcCallRecord) {
  for (const l of listeners) {
    try {
      l(r);
    } catch {}
  }
}

/** Never expose a keyed RPC URL (e.g. Helius ?api-key=) in exhibits. */
export function publicRpcName(endpoint: string): string {
  try {
    const u = new URL(endpoint);
    return u.origin;
  } catch {
    return "solana-rpc";
  }
}

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const SQUADS_V4_PROGRAM = "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf";

export const explorer = {
  account: (a: string, cluster?: string) => `https://explorer.solana.com/address/${a}${cluster && cluster !== "mainnet-beta" ? "?cluster=" + cluster : ""}`,
  tx: (s: string, cluster?: string) => `https://explorer.solana.com/tx/${s}${cluster && cluster !== "mainnet-beta" ? "?cluster=" + cluster : ""}`,
  solscanAccount: (a: string) => `https://solscan.io/account/${a}`,
};

// ---------- typed helpers ----------

export interface MintInfo {
  owner: string;
  decimals: number;
  supplyRaw: bigint;
  supply: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  extensions?: { extension: string; state: any }[];
  slot?: number;
}

export async function getMint(mint: string, url?: string): Promise<{ info: MintInfo | null; r: RpcResult }> {
  const r = await rpc<any>("getAccountInfo", [mint, { encoding: "jsonParsed" }], "Mint account of " + short(mint), { url });
  const v = r.result?.value;
  if (!r.ok || !v) return { info: null, r };
  const p = v.data?.parsed?.info;
  if (!p) return { info: null, r };
  const raw = BigInt(p.supply);
  return {
    info: {
      owner: v.owner,
      decimals: p.decimals,
      supplyRaw: raw,
      supply: Number(raw) / 10 ** p.decimals,
      mintAuthority: p.mintAuthority ?? null,
      freezeAuthority: p.freezeAuthority ?? null,
      extensions: p.extensions ?? undefined,
      slot: r.slot,
    },
    r,
  };
}

export interface TokenAccountsOf {
  accounts: { pubkey: string; amount: number; raw: bigint; decimals?: number }[];
  total: number;
  slot?: number;
}

export async function getTokenBalance(owner: string, mint: string, url?: string): Promise<{ bal: TokenAccountsOf | null; r: RpcResult }> {
  const r = await rpc<any>(
    "getTokenAccountsByOwner",
    [owner, { mint }, { encoding: "jsonParsed" }],
    "Token accounts of " + short(owner) + " for mint " + short(mint),
    { url },
  );
  if (!r.ok || !r.result) return { bal: null, r };
  const accs = (r.result.value ?? []).map((x: any) => {
    const ta = x.account.data.parsed.info.tokenAmount;
    return { pubkey: x.pubkey as string, amount: Number(ta.uiAmountString), raw: BigInt(ta.amount), decimals: Number(ta.decimals ?? 0) };
  });
  return { bal: { accounts: accs, total: accs.reduce((s: number, a: any) => s + a.amount, 0), slot: r.slot }, r };
}

export async function getAccountOwner(addr: string, url?: string): Promise<{ owner: string | null; exists: boolean; executable?: boolean; lamports?: number; r: RpcResult }> {
  const r = await rpc<any>(
    "getAccountInfo",
    [addr, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }],
    "Account " + short(addr),
    { url },
  );
  const v = r.result?.value;
  return { owner: v?.owner ?? null, exists: !!v, executable: v?.executable, lamports: v?.lamports, r };
}

export async function getSignatures(addr: string, limit = 20, before?: string, url?: string) {
  const cfg: any = { limit };
  if (before) cfg.before = before;
  return rpc<any[]>("getSignaturesForAddress", [addr, cfg], "Recent signatures of " + short(addr), { url });
}

export async function getTx(sig: string, url?: string) {
  return rpc<any>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }], "Transaction " + short(sig), {
    ttlMs: 7 * 86400_000,
    url,
  });
}

/** Account parsed as JSON where the RPC can (programs, programData, mints), else base64 data. */
export async function getParsed(addr: string, url?: string) {
  return rpc<any>("getAccountInfo", [addr, { encoding: "jsonParsed" }], "Account data of " + short(addr), { url });
}

export const BPF_UPGRADEABLE = "BPFLoaderUpgradeab1e11111111111111111111111";
export const SYSTEM_PROGRAM = "11111111111111111111111111111111";

export function short(a: string, n = 4): string {
  if (!a || a.length <= n * 2 + 1) return a;
  return a.slice(0, n) + "…" + a.slice(-n);
}

export type SigRow = { signature: string; blockTime: number | null; slot: number; err: unknown };
interface SigStore {
  sigs: [string, number | null, number, unknown][];
  complete: boolean;
}

/**
 * Every signature of an address, newest first. Older pages never change, so the list is kept: a run
 * reads the newest page, finds the first signature it already holds and splices the old list on; a list
 * that was cut short by the page cap is extended from its oldest end. A first read of a busy wallet
 * costs many pages once; every later read costs one.
 */
export async function pagedSignatures(addr: string, maxPages: number, url?: string): Promise<{ ok: boolean; complete: boolean; sigs: SigRow[]; exhibit: Exhibit | null; pages: number }> {
  const key = "sigs:" + addr + "|" + (url ?? "");
  const storedRaw: SigStore | null = sigDisk?.get(key) ?? null;
  // an empty stored list is never trusted (an earlier read from a node that blanked it): read the address again
  const stored: SigStore | null = storedRaw && storedRaw.sigs.length ? storedRaw : null;
  const index = new Map<string, number>();
  stored?.sigs.forEach((x, i) => index.set(x[0], i));
  const fresh: SigRow[] = [];
  let sigs: SigRow[] = fresh;
  let complete = false;
  const keep = (list: SigRow[], done: boolean) => sigDisk?.set(key, { sigs: list.map((x) => [x.signature, x.blockTime, x.slot, x.err]), complete: done } satisfies SigStore);
  let exhibit: Exhibit | null = null;
  let before: string | undefined;
  let pages = 0;
  let spliceAt = -1;
  let reachedEnd = false;
  let ok = true;
  try {
    for (;;) {
      if (pages >= maxPages) break;
      const r = await getSignatures(addr, 1000, before, url);
      pages++;
      if (!exhibit) exhibit = r.exhibit;
      if (!r.ok) {
        ok = false;
        break;
      }
      const list = (r.result ?? []) as SigRow[];
      const hit = list.findIndex((x) => index.has(x.signature));
      if (hit >= 0) {
        fresh.push(...list.slice(0, hit));
        spliceAt = index.get(list[hit].signature)!;
        break;
      }
      fresh.push(...list);
      if (list.length < 1000) {
        reachedEnd = true;
        break;
      }
      before = list[list.length - 1].signature;
    }
    sigs = fresh;
    complete = reachedEnd;
    if (spliceAt >= 0 && stored) {
      sigs = fresh.concat(stored.sigs.slice(spliceAt).map(([signature, blockTime, slot, err]) => ({ signature, blockTime, slot, err })));
      complete = stored.complete;
      // a list that stopped short of the wallet's first transaction grows from its oldest end
      while (ok && !complete && pages < maxPages) {
        const last = sigs[sigs.length - 1]?.signature;
        const r = await getSignatures(addr, 1000, last, url);
        pages++;
        if (!r.ok) {
          ok = false;
          break;
        }
        const list = (r.result ?? []) as SigRow[];
        sigs.push(...list);
        if (list.length < 1000) complete = true;
      }
    }
    if (ok && sigs.length && sigDisk) sigDisk.set(key, { sigs: sigs.map((x) => [x.signature, x.blockTime, x.slot, x.err]), complete } satisfies SigStore);
    else if (!ok && !stored && sigs.length && sigDisk) sigDisk.set(key, { sigs: sigs.map((x) => [x.signature, x.blockTime, x.slot, x.err]), complete: false } satisfies SigStore);
  } catch (e) {
    // a deadline mid-walk keeps what was read, so the next run goes on from there
    if (e instanceof DeadlineError && !stored && fresh.length) keep(fresh, false);
    else if (e instanceof DeadlineError && stored && spliceAt >= 0 && sigs.length > stored.sigs.length - spliceAt) keep(sigs, complete);
    throw e;
  }
  return { ok, complete, sigs, exhibit, pages };
}
