// daemon: the agent running on its own. One process, one job at a time (a small queue):
//  · every 60 s a heartbeat (public/heartbeat.json) with what ran last and what runs next;
//  · every hour at :05 UTC the examiner re-rules every filing, then the register, notices,
//    notice seals and the hourly Merkle root on devnet (log reason "trigger: schedule (hourly)");
//  · every day at 03:30 UTC the clerk sweeps the Blockworks sitemaps for new Solana filings;
//  · the watcher follows the demonstration lock on devnet and re-rules it on any change;
//  · demonstration requests from the site (state/demo/requests.json) are run one at a time.
//   npx tsx worker/daemon.ts
import os from "node:os";
import { spawn } from "node:child_process";
import { flushAccounting, log, runId, store, totals } from "./context";
import type { FilingMeta } from "../lib/core/types";
import { demoKeysPresent, demoToken, reExamineLock, slot, stageAndCure, runs, warmLock } from "./demo";
import { AccountWatcher } from "./watcher";
import type { DemoRequest } from "../lib/core/demo";

const startedAt = new Date().toISOString();
const state = {
  lastHourly: null as null | { at: string; ms: number; filings: number; credits: number; error?: string },
  lastDaily: null as null | { at: string; added: string[]; error?: string },
  lastDemo: null as null | { at: string; id: string; error?: string },
  current: null as null | string,
  jobs: 0,
};

// ---------------------------------------------------------------- one job at a time
let chain: Promise<unknown> = Promise.resolve();
function job<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const next = chain.then(async () => {
    state.current = name;
    try {
      return await fn();
    } finally {
      state.current = null;
      state.jobs++;
    }
  });
  chain = next.catch(() => {});
  return next;
}

// ---------------------------------------------------------------- schedule
const nextAt = (minute: number, hour?: number) => {
  const d = new Date();
  d.setUTCSeconds(0, 0);
  d.setUTCMinutes(minute);
  if (hour !== undefined) d.setUTCHours(hour);
  if (d.getTime() <= Date.now()) hour === undefined ? d.setUTCHours(d.getUTCHours() + 1) : d.setUTCDate(d.getUTCDate() + 1);
  return d;
};
let hourlyAt = nextAt(5);
let dailyAt = nextAt(30, 3);

async function hourly() {
  const t0 = Date.now();
  const trigger = "trigger: schedule (hourly)";
  const before = totals.cgCredits;
  let filings = 0;
  try {
    const { examineFiling, writeRegister } = await import("./examiner");
    const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
    for (const m of index) {
      try {
        await examineFiling(m.slug, { trigger });
        filings++;
      } catch (e) {
        await log({ actor: "examiner", action: "run failed; last good ruling kept", reason: `${trigger} · job isolation (one token's failure never stops the fleet)`, subject: m.slug, outputs: (e as Error).message });
      }
    }
    await writeRegister();
    const { fileNotices } = await import("./crier");
    await fileNotices({ trigger });
    const { sealChanged, sealNotices } = await import("./notary");
    await sealNotices();
    await sealChanged();
    state.lastHourly = { at: new Date().toISOString(), ms: Date.now() - t0, filings, credits: totals.cgCredits - before };
  } catch (e) {
    state.lastHourly = { at: new Date().toISOString(), ms: Date.now() - t0, filings, credits: totals.cgCredits - before, error: (e as Error).message.slice(0, 200) };
  }
  await flushAccounting({ lastJob: "hourly", lastJobMs: Date.now() - t0, lastTrigger: trigger });
}

/** The sweep edits filings/registry.json, so ingest and read run in a fresh process that loads it. */
function child(args: string[]): Promise<number> {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [...process.execArgv, "worker/run.ts", ...args], { cwd: process.cwd(), env: process.env, stdio: "inherit" });
    p.on("exit", (code) => resolve(code ?? 1));
  });
}

async function daily() {
  const trigger = "trigger: schedule (daily)";
  try {
    const { discover } = await import("./clerk");
    const r = await discover({ trigger });
    if (r.added.length) {
      await child(["ingest"]);
      await child(["read", r.added.join(",")]);
      const { examineFiling, writeRegister } = await import("./examiner");
      for (const s of r.added) await examineFiling(s, { trigger }).catch(() => {});
      await writeRegister();
    }
    state.lastDaily = { at: new Date().toISOString(), added: r.added };
  } catch (e) {
    state.lastDaily = { at: new Date().toISOString(), added: [], error: (e as Error).message.slice(0, 200) };
  }
  await flushAccounting({ lastJob: "daily", lastTrigger: trigger });
}

// ---------------------------------------------------------------- demonstration
let watcher: AccountWatcher | null = null;
async function pollRequests() {
  if (!watcher || state.current) return;
  const q = (await store.readJSON<DemoRequest[]>("state", "demo/requests.json")) ?? [];
  const next = q.find((r) => r.status === "queued");
  if (!next) return;
  const free = await slot();
  next.status = free.ok ? "running" : "refused";
  if (!free.ok) next.why = free.why;
  await store.writeJSON("state", "demo/requests.json", q.slice(-100));
  if (!free.ok) return;
  await job("demo", async () => {
    const run = await stageAndCure({
      trigger: "trigger: request from /demo (Stage the breach)",
      requestedAt: next.at,
      waitForChange: (ms) => watcher!.waitForChange(ms),
      onStep: async (r) => {
        const q2 = (await store.readJSON<DemoRequest[]>("state", "demo/requests.json")) ?? [];
        const me = q2.find((x) => x.id === next.id);
        if (me) {
          me.runId = r.id;
          await store.writeJSON("state", "demo/requests.json", q2);
        }
      },
    });
    const q3 = (await store.readJSON<DemoRequest[]>("state", "demo/requests.json")) ?? [];
    const me = q3.find((x) => x.id === next.id);
    if (me) {
      me.status = "done";
      me.runId = run.id;
      if (run.error) me.why = run.error;
      await store.writeJSON("state", "demo/requests.json", q3);
    }
    state.lastDemo = { at: new Date().toISOString(), id: run.id, error: run.error };
    await flushAccounting({ lastJob: "demo" });
  });
}

// ---------------------------------------------------------------- heartbeat
async function heartbeat() {
  const last = (await runs())[0];
  await store.writeJSON("public", "heartbeat.json", {
    at: new Date().toISOString(),
    host: process.env.SWORN_HOST_LABEL || os.hostname(),
    runId,
    startedAt,
    uptimeS: Math.round(process.uptime()),
    current: state.current,
    jobs: state.jobs,
    lastHourly: state.lastHourly,
    nextHourly: hourlyAt.toISOString(),
    lastDaily: state.lastDaily,
    nextDaily: dailyAt.toISOString(),
    watcher: watcher?.status() ?? null,
    lastDemoRun: last ? { id: last.id, sentAt: last.sentAt, verdict: last.verdict, ms: last.ms, error: last.error } : null,
  });
}

async function main() {
  console.log(`sworn daemon ${runId} on ${os.hostname()} · store ${process.env.STORE_DRIVER || "local"}`);
  await log({ actor: "scheduler", action: "daemon started", reason: "trigger: service start (systemd)", outputs: `hourly at :05 UTC (next ${hourlyAt.toISOString()}), daily sweep 03:30 UTC, heartbeat 60 s, demo requests every 3 s` });
  const tok = await demoToken();
  if (tok && demoKeysPresent()) {
    watcher = new AccountWatcher(tok.wallets.team.tokenAccount, (src) => {
      // A change nobody staged: rule it anyway.
      job("watcher", async () => {
        const r = await reExamineLock(`trigger: watcher (team token account changed, seen by ${src})`);
        await flushAccounting({ lastJob: "watcher" });
        return r;
      }).catch(() => {});
    });
    await watcher.start().catch(async (e) => {
      watcher = null;
      await log({ actor: "watcher", action: "could not start", reason: "watcher", outputs: (e as Error).message.slice(0, 200) });
    });
    job("warm", warmLock).catch(() => {});
  } else await log({ actor: "watcher", action: "not started", reason: "the demonstration token or its keys are not on this machine" });

  await heartbeat().catch(() => {});
  setInterval(() => heartbeat().catch((e) => console.error("heartbeat", e.message)), 60_000);
  setInterval(() => pollRequests().catch((e) => console.error("requests", e.message)), 3_000);
  setInterval(() => {
    if (Date.now() >= hourlyAt.getTime()) {
      hourlyAt = nextAt(5);
      job("hourly", hourly).catch(() => {});
    }
    if (Date.now() >= dailyAt.getTime()) {
      dailyAt = nextAt(30, 3);
      job("daily", daily).catch(() => {});
    }
  }, 15_000);
  if (process.argv.includes("--hourly-now")) job("hourly", hourly).catch(() => {});

  const stop = async () => {
    await watcher?.stop();
    await log({ actor: "scheduler", action: "daemon stopped", reason: "signal" }).catch(() => {});
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
