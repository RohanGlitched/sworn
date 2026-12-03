// The demonstration breach on Solana DEVNET: Sworn's own key moves 5,000,000 EXHBT out of the
// locked team wallet of its own demonstration filing, the watcher sees the token account
// change, the examiner re-rules only that lock, the crier files a notice and the notary seals
// it. Two minutes later the tokens go back (the cure). Every timestamp is taken on the worker's
// clock and written to demo/runs.json; nothing is estimated.
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, createTransferCheckedInstruction } from "@solana/spl-token";
import { clearRpcCache } from "../lib/core/rpc";
import type { FilingMeta, Notice, RulingSet } from "../lib/core/types";
import { CURE_AFTER_MS, STAGE_AMOUNT, slotFor, type DemoRun } from "../lib/core/demo";
import { log, store } from "./context";
import { loadNotary, notaryCluster, sealNotice } from "./notary";

export { STAGE_AMOUNT, CURE_AFTER_MS, MIN_GAP_MS, MAX_PER_DAY, type DemoRun } from "../lib/core/demo";

export interface DemoToken {
  mint: string;
  decimals: number;
  program: string;
  feePayer: string;
  wallets: Record<string, { owner: string; tokenAccount: string; initial: number }>;
}

const DIR = () => path.join(os.homedir(), ".long-tail", "sworn", "demo");
const keyOf = (name: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path.join(DIR(), `${name}.json`), "utf8"))));
export const demoKeysPresent = () => existsSync(path.join(DIR(), "team.json")) && existsSync(path.join(DIR(), "exchange.json"));

export function devnetConnection() {
  notaryCluster();
  return new Connection(process.env.NOTARY_RPC_URL || "https://api.devnet.solana.com", { commitment: "confirmed", wsEndpoint: process.env.NOTARY_WS_URL || undefined });
}

export async function demoToken(): Promise<DemoToken | null> {
  return store.readJSON<DemoToken>("public", "demo/token.json");
}

export async function runs(): Promise<DemoRun[]> {
  return (await store.readJSON<DemoRun[]>("public", "demo/runs.json")) ?? [];
}

export async function saveRun(run: DemoRun) {
  const all = await runs();
  const i = all.findIndex((r) => r.id === run.id);
  if (i >= 0) all[i] = run;
  else all.unshift(run);
  await store.writeJSON("public", "demo/runs.json", all.slice(0, 200));
  await writeLatency(all);
}

/** Summary of measured runs only (median and max of each step). */
export async function writeLatency(all?: DemoRun[]) {
  const done = (all ?? (await runs())).filter((r) => r.ms?.seal !== undefined);
  // Times from one host only: the host of the latest measured run (the VM once it is deployed).
  const host = done[0]?.host;
  const list = done.filter((r) => r.host === host);
  const stat = (k: keyof NonNullable<DemoRun["ms"]>) => {
    const v = list.map((r) => r.ms?.[k]).filter((x): x is number => typeof x === "number").sort((a, b) => a - b);
    if (!v.length) return null;
    return { n: v.length, median: v[Math.floor((v.length - 1) / 2)], p90: v[Math.min(v.length - 1, Math.floor(v.length * 0.9))], max: v[v.length - 1], min: v[0] };
  };
  await store.writeJSON("public", "demo/latency.json", {
    at: new Date().toISOString(),
    runs: list.length,
    host: host ?? null,
    definition: "Milliseconds on the worker's clock from the moment the staged breach transaction was confirmed on Solana devnet (commitment confirmed, as the sender saw it) to: detect = the watcher saw the token account change (0 when the subscription fired before the sender's own confirmation came back); notice = the ruling turned Breached and the notice was filed; seal = the notice's memo transaction confirmed on devnet. detectFromSend is measured from the moment the transaction was sent.",
    detect: stat("detect"),
    detectFromSend: stat("detectFromSend"),
    notice: stat("notice"),
    seal: stat("seal"),
    cureDetect: stat("cureDetect"),
  });
}

export async function slot(now = Date.now()) {
  return slotFor(await runs(), now);
}

async function transfer(from: "team" | "exchange", to: "team" | "exchange", tok: DemoToken) {
  const conn = devnetConnection();
  const payer = loadNotary();
  const owner = keyOf(from);
  const ix = createTransferCheckedInstruction(
    new PublicKey(tok.wallets[from].tokenAccount),
    new PublicKey(tok.mint),
    new PublicKey(tok.wallets[to].tokenAccount),
    owner.publicKey,
    BigInt(STAGE_AMOUNT) * 10n ** BigInt(tok.decimals),
    tok.decimals,
    [],
    TOKEN_2022_PROGRAM_ID,
  );
  const tx = new Transaction().add(ix);
  tx.feePayer = payer.publicKey;
  const sentAt = new Date().toISOString();
  const sig = await sendAndConfirmTransaction(conn, tx, [payer, owner], { commitment: "confirmed" });
  return { sig, sentAt, confirmedAt: new Date().toISOString() };
}

type Examine = (trigger: string) => Promise<{ verdict: string; notice?: Notice; withdrawn?: Notice[] }>;

/**
 * Re-rule only the lock claim, file notices, seal: the work the watcher does on a change.
 * Returns the lock ruling's verdict and the notice filed (if any).
 */
export const reExamineLock: Examine = async (trigger) => {
  clearRpcCache();
  const meta = await store.readJSON<FilingMeta>("public", "filings/sworn-demo/meta.json");
  if (!meta) throw new Error("demo filing not ingested");
  const claims = await store.readJSON<{ kept: { id: string; type: string }[] }>("public", `claims/${meta.filingId}.json`);
  const lock = claims?.kept.find((c) => c.type === "wallet_lock");
  if (!lock) throw new Error("demo lock claim missing");
  const { examineFiling } = await import("./examiner");
  await examineFiling("sworn-demo", { fresh: true, only: [lock.id], trigger });
  const { readFull } = await import("./publish");
  const set = await readFull(meta.filingId);
  const r = set?.rulings.find((x) => x.claimId === lock.id);
  const { fileNotices } = await import("./crier");
  const res = await fileNotices({ only: ["sworn-demo"], trigger });
  const notice = res.added.find((n) => n.claimId === lock.id);
  return { verdict: r?.verdict ?? "cant_check", notice, withdrawn: res.withdrawn };
};

/**
 * Re-rule the lock once at service start, so the lock wallet's transaction history is in the RPC
 * cache before the first staged breach (a cold cache cost 43 s of devnet RPC reads on the first
 * live run). Files no notice.
 */
export async function warmLock() {
  const meta = await store.readJSON<FilingMeta>("public", "filings/sworn-demo/meta.json");
  const claims = meta ? await store.readJSON<{ kept: { id: string; type: string }[] }>("public", `claims/${meta.filingId}.json`) : null;
  const lock = claims?.kept.find((c) => c.type === "wallet_lock");
  if (!lock) return;
  const { examineFiling } = await import("./examiner");
  await examineFiling("sworn-demo", { fresh: true, only: [lock.id], trigger: "trigger: service start (warm the lock wallet's history cache)" });
}

/** Seal a new notice or cure and write it back to demo/notices.json. */
async function sealAndSave(n: Notice, kind: "notice" | "withdraw") {
  const seal = await sealNotice(n, kind);
  await saveNotice(n);
  return seal;
}

async function saveNotice(n: Notice) {
  const { readNotices, writeNotices } = await import("./crier");
  const all = await readNotices(true);
  const i = all.findIndex((x) => x.id === n.id);
  if (i >= 0) all[i] = n;
  await writeNotices(true, all);
}

/** What the watcher did about one change of the lock's token account (one entry per change it saw). */
export interface WatchEvent {
  seq: number;
  src: string;
  detectedAt: string;
  ruledAt?: string;
  verdict?: string;
  noticeId?: string;
  noticeAt?: string;
  notice?: Notice;
  sealTx?: string;
  sealedAt?: string;
  withdrawnSeals?: { id: string; tx?: string }[];
  done: boolean;
  error?: string;
}
const bus: WatchEvent[] = [];
let busWaiters: (() => void)[] = [];
export const watchMark = () => (bus.length ? bus[bus.length - 1].seq + 1 : 1);

/**
 * The watcher's reaction to a change of the lock's token account: re-rule the lock claim, file the
 * notice, seal it (or seal the withdrawal when the tokens are back). This is the only code that does
 * it: a change nobody staged and the demonstration's own breach take exactly this path, started by the
 * AccountWatcher's callback in the daemon. stageAndCure only sends the transactions and reads this log.
 */
export async function reactToChange(src: string, trigger: string): Promise<WatchEvent> {
  const ev: WatchEvent = { seq: watchMark(), src, detectedAt: new Date().toISOString(), done: false };
  bus.push(ev);
  if (bus.length > 50) bus.splice(0, bus.length - 50);
  const wake = () => {
    const w = busWaiters;
    busWaiters = [];
    w.forEach((f) => f());
  };
  try {
    const ex = await reExamineLock(trigger);
    ev.ruledAt = new Date().toISOString();
    ev.verdict = ex.verdict;
    if (ex.notice) {
      ev.noticeId = ex.notice.id;
      ev.noticeAt = new Date().toISOString();
      ev.notice = ex.notice;
      const seal = await sealAndSave(ex.notice, "notice");
      ev.sealTx = seal?.tx;
      ev.sealedAt = new Date().toISOString();
    }
    ev.withdrawnSeals = [];
    for (const w of ex.withdrawn ?? []) {
      const s = await sealAndSave(w, "withdraw");
      ev.withdrawnSeals.push({ id: w.id, tx: s?.tx });
    }
  } catch (e) {
    ev.error = (e as Error).message.slice(0, 200);
  }
  ev.done = true;
  wake();
  return ev;
}

/** The first finished watcher event at or after `mark` (null after the timeout). */
async function nextWatchEvent(mark: number, timeoutMs: number): Promise<WatchEvent | null> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const ev = bus.find((e) => e.seq >= mark && e.done);
    if (ev) return ev;
    const left = end - Date.now();
    if (left <= 0) return null;
    await new Promise<void>((r) => {
      const t = setTimeout(r, Math.min(left, 5_000));
      busWaiters.push(() => {
        clearTimeout(t);
        r();
      });
    });
  }
}

/**
 * Stage one breach and wait for the watcher to rule it, then cure. `waitForChange` is the
 * The stager only sends the transactions; the AccountWatcher callback (reactToChange) does the ruling,
 * the notice and the seal, and the timings here are read from what it recorded.
 */
export async function stageAndCure(opts: {
  trigger: string;
  requestedAt?: string;
  onStep?: (run: DemoRun) => Promise<void> | void;
  /** Bench mode (CLI only): skip the public slot rule and cure sooner. */
  bench?: { cureAfterMs: number };
}) {
  const tok = await demoToken();
  if (!tok || !demoKeysPresent()) throw new Error("demo token or keys missing on this machine");
  const free = opts.bench ? { ok: true, why: "" } : await slot();
  if (!free.ok) throw new Error(free.why);
  const run: DemoRun = { id: "D-" + Date.now().toString(36), trigger: opts.trigger, requestedAt: opts.requestedAt, host: process.env.SWORN_HOST_LABEL || os.hostname() };
  const step = async () => {
    await saveRun(run);
    await opts.onStep?.(run);
  };
  try {
    // 1. stage: send the breach; the watcher (not this function) sees the change and reacts
    const mark = watchMark();
    const t = await transfer("team", "exchange", tok);
    Object.assign(run, { stageTx: t.sig, sentAt: t.sentAt, confirmedAt: t.confirmedAt });
    await log({ actor: "watcher", action: "staged a breach of the demonstration lock", reason: `${opts.trigger} · demonstration on Sworn's own devnet token`, subject: "sworn-demo", outputs: `${STAGE_AMOUNT.toLocaleString("en-US")} EXHBT team → exchange, tx ${t.sig}` });
    await step();
    // 2. read what the watcher did
    const ev = await nextWatchEvent(mark, 120_000);
    if (!ev) throw new Error("the watcher did not react within 120 s");
    if (ev.error) throw new Error("the watcher's reaction failed: " + ev.error);
    run.detectedAt = ev.detectedAt;
    run.detectedBy = (ev.src as DemoRun["detectedBy"]) ?? "poll";
    run.ruledAt = ev.ruledAt;
    run.verdict = ev.verdict;
    if (ev.notice) {
      run.noticeId = ev.noticeId;
      run.noticeAt = ev.noticeAt;
      run.sealTx = ev.sealTx;
      run.sealedAt = ev.sealedAt;
      ev.notice.latency = { txAt: run.confirmedAt, detectedAt: run.detectedAt, ruledAt: run.ruledAt, noticeAt: run.noticeAt, sealedAt: run.sealedAt, ms: new Date(run.sealedAt!).getTime() - new Date(run.confirmedAt!).getTime() };
      await saveNotice(ev.notice);
    }
    const t0 = new Date(run.confirmedAt!).getTime();
    run.ms = {
      detect: Math.max(0, new Date(run.detectedAt).getTime() - t0),
      detectFromSend: new Date(run.detectedAt).getTime() - new Date(run.sentAt!).getTime(),
      notice: run.noticeAt ? new Date(run.noticeAt).getTime() - t0 : undefined,
      seal: run.sealedAt && run.sealTx ? new Date(run.sealedAt).getTime() - t0 : undefined,
    };
    await step();
    // 3. cure after two minutes
    await new Promise((r) => setTimeout(r, opts.bench?.cureAfterMs ?? CURE_AFTER_MS));
    const mark2 = watchMark();
    const c = await transfer("exchange", "team", tok);
    run.cureTx = c.sig;
    run.curedAt = c.confirmedAt;
    await log({ actor: "watcher", action: "cured the staged breach", reason: "demo: the tokens go back two minutes after staging", subject: "sworn-demo", outputs: `${STAGE_AMOUNT.toLocaleString("en-US")} EXHBT exchange → team, tx ${c.sig}` });
    const ev2 = await nextWatchEvent(mark2, 120_000);
    if (!ev2) throw new Error("the watcher did not react to the cure within 120 s");
    run.ms.cureDetect = Math.max(0, new Date(ev2.detectedAt).getTime() - new Date(c.confirmedAt).getTime());
    run.cureRuledAt = ev2.ruledAt;
    run.cureVerdict = ev2.verdict;
    run.withdrawalSealTx = ev2.withdrawnSeals?.find((w) => w.id === run.noticeId)?.tx;
    await step();
  } catch (e) {
    run.error = (e as Error).message.slice(0, 300);
    await saveRun(run);
    await log({ actor: "watcher", action: "demonstration run failed", reason: opts.trigger, subject: "sworn-demo", outputs: run.error });
  }
  return run;
}
