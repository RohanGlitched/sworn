// Run context for worker jobs: run id, agent log, call accounting, Coingecko file cache.
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { loadEnv } from "../lib/core/env";
import { onCgCall, setPersistentCache, type CgCallRecord } from "../lib/core/cg";
import { onRpcCall, setPersistentTxCache, setPersistentSigCache, type RpcCallRecord } from "../lib/core/rpc";
import { fileCache, shardCache, getStore, dataRoot } from "../lib/core/store";
import { setWindowCheckpoint } from "../lib/core/fetchers";
import type { LogCall, LogEntry } from "../lib/core/types";

loadEnv();

export const store = getStore();
export const runId = "run-" + new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "") + "Z";

// Persistent Coingecko cache in data/state (gitignored) so re-runs inside the TTL spend nothing.
const cgFile = fileCache(path.join(dataRoot(), "state", "cache", "coingecko.json"));
setPersistentCache({ get: (k) => cgFile.get(k), set: (k, v) => cgFile.set(k, v) });
// Confirmed transactions never change: kept on disk so each hourly process re-reads none of them.
const txFile = shardCache(path.join(dataRoot(), "state", "cache", "tx"));
setPersistentTxCache({ get: (k) => txFile.get(k), set: (k, v) => txFile.set(k, v) });
// A wallet's signature list: read once, then only extended (see pagedSignatures).
const sigFile = shardCache(path.join(dataRoot(), "state", "cache", "sigs"));
setPersistentSigCache({ get: (k) => sigFile.get(k), set: (k, v) => sigFile.set(k, v) });
/** Write the disk caches now (a finished transfer window, a stopped filing). */
export function flushCaches() {
  try {
    cgFile.flush();
    txFile.flush();
    sigFile.flush();
  } catch {}
}
let lastCheckpoint = 0;
setWindowCheckpoint(() => {
  if (Date.now() - lastCheckpoint < 20_000) return; // cheap windows in quick succession share one write
  lastCheckpoint = Date.now();
  flushCaches();
});
// written every few minutes too, so a long run that is stopped keeps what it read
setInterval(() => {
  try {
    txFile.flush();
    sigFile.flush();
  } catch {}
}, 180_000).unref();

let pending: LogCall[] = [];
// Each queue lane runs its jobs in their own context, so two jobs at once keep their own run id
// and their own list of calls (the log entry of one never carries the calls of the other).
const jobCtx = new AsyncLocalStorage<{ runId: string; pending: LogCall[] }>();
export function inJobContext<T>(runId: string, fn: () => Promise<T>): Promise<T> {
  return jobCtx.run({ runId, pending: [] }, fn);
}
const sink = () => jobCtx.getStore()?.pending ?? pending;
export const totals = { cgMs: 0, rpcMs: 0, cgLive: 0, rpcLive: 0, cgCredits: 0, cgCalls: 0, cgCached: 0, rpcCalls: 0, rpcCached: 0, inputTokens: 0, outputTokens: 0, lamports: 0 };

onCgCall((r: CgCallRecord) => {
  if (r.cached) totals.cgCached++;
  else {
    totals.cgMs += r.ms;
    totals.cgLive++;
    totals.cgCalls++;
    totals.cgCredits += r.credits;
  }
  sink().push({ kind: "coingecko", what: r.path, status: r.status, ms: r.ms, credits: r.credits, cached: r.cached, sha256: r.sha256 });
});
onRpcCall((r: RpcCallRecord) => {
  if (r.cached) totals.rpcCached++;
  else {
    totals.rpcCalls++;
    totals.rpcLive++;
    totals.rpcMs += r.ms;
  }
  sink().push({ kind: "solana-rpc", what: r.method, ms: r.ms, cached: r.cached, sha256: r.sha256, status: r.ok ? 200 : 0 });
});

/** Drop calls a job logs itself, so the next entry of another job doesn't list them. */
export function untrackCalls(pred: (c: LogCall) => boolean) {
  const j = jobCtx.getStore();
  if (j) j.pending = j.pending.filter((c) => !pred(c));
  else pending = pending.filter((c) => !pred(c));
}

/** Take the calls made since the last log entry. */
export function takeCalls(): LogCall[] {
  const j = jobCtx.getStore();
  if (j) {
    const c = j.pending;
    j.pending = [];
    return c;
  }
  const c = pending;
  pending = [];
  return c;
}

const today = () => new Date().toISOString().slice(0, 10);

/** A run id for one job of the daemon: its log entries group as their own run, named by the job. */
export function jobRunId(job: string, at = new Date()): string {
  return "run-" + at.toISOString().replace(/[-:]/g, "").replace(/\..*/, "") + "Z-" + job;
}
let currentRun: string | null = null;
/** Log entries written until the next call belong to this run (null: the process's own run). */
export function setRun(id: string | null) {
  currentRun = id;
}

export async function log(e: Omit<LogEntry, "at" | "runId" | "calls"> & { calls?: LogCall[]; runId?: string }) {
  const calls = e.calls ?? takeCalls();
  const credits = calls.reduce((s, c) => s + (c.kind === "coingecko" ? c.credits ?? 0 : 0), 0);
  const entry: LogEntry = {
    at: new Date().toISOString(),
    ...e,
    runId: e.runId ?? jobCtx.getStore()?.runId ?? currentRun ?? runId,
    calls: calls.length ? calls : undefined,
    cost: { ...(e.cost ?? {}), credits: (e.cost?.credits ?? 0) + credits || undefined },
  };
  await store.appendLine("public", `log/${today()}.jsonl`, JSON.stringify(entry));
  const short = `${entry.actor.padEnd(8)} ${entry.action}${entry.subject ? " [" + entry.subject + "]" : ""}`;
  console.log(new Date().toISOString().slice(11, 19), short, calls.length ? `(${calls.length} calls, ${credits} credits)` : "");
}

/** Persist credit usage per UTC day and month (state) and the heartbeat (public). */
export async function flushAccounting(extra: Record<string, unknown> = {}) {
  cgFile.flush();
  txFile.flush();
  sigFile.flush();
  const credits = (await store.readJSON<Record<string, number>>("state", "credits.json")) ?? {};
  const d = today();
  const m = d.slice(0, 7);
  // Two processes share this file (the daemon and its hourly child): only a process that spent
  // credits writes it, so a zero never overwrites another process's count.
  if (totals.cgCredits > 0) {
    credits[d] = (credits[d] ?? 0) + totals.cgCredits;
    credits[m] = (credits[m] ?? 0) + totals.cgCredits;
    await store.writeJSON("state", "credits.json", credits);
  }
  const health = (await store.readJSON<Record<string, any>>("public", "health.json")) ?? {};
  await store.writeJSON("public", "health.json", {
    ...health,
    at: new Date().toISOString(),
    lastRun: runId,
    creditsToday: credits[d],
    creditsMonth: credits[m],
    creditsMonthlyShare: Number(process.env.CG_MONTHLY_SHARE || 60000),
    ...extra,
  });
  const used = totals.cgCredits;
  totals.cgCredits = 0;
  return { creditsThisRun: used, creditsToday: credits[d], creditsMonth: credits[m] };
}
