// Solana JSON-RPC client (mainnet reads). Gate + retries + exhibit records.
import { Gate, TtlCache, sleep } from "./gate";
import { sha256Hex } from "./hash";
import { SOLANA_RPC } from "./env";
import { checkDeadline, fetchSignal } from "./deadline";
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
const gate = new Gate(3, 120);
const cache = new TtlCache<{ body: string; at: string; ms: number }>(600);
// Confirmed transactions never change: a separate, larger cache so the hourly run re-reads none.
const txCache = new TtlCache<{ body: string; at: string; ms: number }>(4000);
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
        url: publicRpcName(endpoint),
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
  let lastErr = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    checkDeadline();
    const started = Date.now();
    try {
      const res = await gate.run(() =>
        fetch(endpoint, {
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
      if (res.status === 429 || res.status >= 500) {
        lastErr = "Solana RPC status " + res.status;
        emit({ method, ms, ok: false, cached: false, at });
        await sleep(400 * 2 ** attempt + Math.random() * 300);
        continue;
      }
      emit({ method, ms, ok: true, cached: false, at, sha256: sha256Hex(body) });
      if (ttl > 0 && res.ok && !(method === "getTransaction" && body.includes('"result":null'))) {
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
  accounts: { pubkey: string; amount: number; raw: bigint }[];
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
    return { pubkey: x.pubkey as string, amount: Number(ta.uiAmountString), raw: BigInt(ta.amount) };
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
  return rpc<any>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }], "Transaction " + short(sig), {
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
