// daemon: the agent running on its own. Two lanes:
//  · the hourly run (every hour at :05 UTC) is a child process (worker/run.ts hourly): the
//    examiner re-rules every filing into staging, then the register, its seal on devnet, the
//    notices and their seals are published together;
//  · everything else shares one in-process queue, one job at a time: the daily sweep (03:30 UTC),
//    the devnet demonstration lock and its watcher, demonstration requests from the site
//    (state/demo/requests.json), and the mainnet watcher of the declared wallets (read-only).
// Every 60 s a heartbeat (public/heartbeat.json) says what runs now, what ran last and what runs
// next; lastHourly and lastDaily survive restarts (state/daemon/state.json).
//   npx tsx worker/daemon.ts
import os from "node:os";
import { spawn } from "node:child_process";
import { flushAccounting, jobRunId, log, runId, setRun, store } from "./context";
import { demoKeysPresent, demoToken, reExamineLock, slot, stageAndCure, runs, warmLock } from "./demo";
import { AccountWatcher } from "./watcher";
import { MainnetWatcher, type WatchTarget } from "./mainwatch";
import type { DemoRequest } from "../lib/core/demo";

const startedAt = new Date().toISOString();
/** The last completed hourly run, as the child wrote it (state/daemon/last-hourly.json). */
interface LastHourly {
  startedAt: string;
  at: string;
  ms: number;
  filings: number;
  reruled: number;
  sealId: string | null;
  noticesAdded?: number;
  withheld?: number;
  credits: number;
  error?: string;
}
const state = {
  lastHourly: null as null | LastHourly,
  lastDaily: null as null | { at: string; added: string[]; error?: string },
  lastDemo: null as null | { at: string; id: string; error?: string },
  current: null as null | string,
  jobs: 0,
  hourlyRunning: null as null | { startedAt: string; pid?: number },
};

const STATE_KEY = "daemon/state.json";
async function saveState() {
  await store.writeJSON("state", STATE_KEY, { lastHourly: state.lastHourly, lastDaily: state.lastDaily, lastDemo: state.lastDemo }).catch(() => {});
}
async function loadState() {
  const s = await store.readJSON<Partial<typeof state>>("state", STATE_KEY).catch(() => null);
  if (s?.lastHourly) state.lastHourly = s.lastHourly;
  if (s?.lastDaily) state.lastDaily = s.lastDaily;
  if (s?.lastDemo) state.lastDemo = s.lastDemo;
}

/** Minutes the running hourly child probably has left, from the last run's duration. */
function hourlyMinutesLeft(): number | null {
  if (!state.hourlyRunning) return null;
  const typical = state.lastHourly?.ms ?? 20 * 60_000;
  return Math.max(1, Math.round((typical - (Date.now() - Date.parse(state.hourlyRunning.startedAt))) / 60_000));
}

// ---------------------------------------------------------------- the queue: one job at a time
let chain: Promise<unknown> = Promise.resolve();
function job<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const next = chain.then(async () => {
    state.current = name;
    // each job's log entries form their own run, named by the job ("watcher", "demo", "daily")
    setRun(jobRunId(/^(mainnet-watch|watcher)/.test(name) ? "watcher" : name));
    try {
      return await fn();
    } finally {
      setRun(null);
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

/** A worker command in a fresh process (the hourly run; the sweep's ingest and read). */
function child(args: string[], env: Record<string, string> = {}): Promise<number> {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [...process.execArgv, "worker/run.ts", ...args], { cwd: process.cwd(), env: { ...process.env, ...env }, stdio: "inherit" });
    if (args[0] === "hourly" && state.hourlyRunning) state.hourlyRunning.pid = p.pid;
    p.on("exit", (code) => resolve(code ?? 1));
  });
}

/** The hourly run in its own process, so the queue (demonstration, watchers) never waits on it. */
async function hourly(trigger = "trigger: schedule (hourly)") {
  if (state.hourlyRunning) return;
  // a watcher re-rule in the queue seals too; two seals at once would race on the register
  while (state.current === "mainnet-watch") await new Promise((r) => setTimeout(r, 5_000));
  const t0 = Date.now();
  state.hourlyRunning = { startedAt: new Date(t0).toISOString() };
  await heartbeat().catch(() => {});
  const code = await child(["hourly"], { SWORN_TRIGGER: trigger });
  const r = await store.readJSON<Partial<LastHourly>>("state", "daemon/last-hourly.json").catch(() => null);
  const fresh = !!r?.at && Date.parse(r.at) >= t0;
  state.lastHourly = {
    startedAt: new Date(t0).toISOString(),
    at: new Date().toISOString(),
    ms: Date.now() - t0,
    filings: fresh ? r!.filings ?? 0 : 0,
    reruled: fresh ? r!.reruled ?? r!.filings ?? 0 : 0,
    sealId: fresh ? r!.sealId ?? null : null,
    noticesAdded: fresh ? r!.noticesAdded : undefined,
    withheld: fresh ? r!.withheld : undefined,
    credits: fresh ? r!.credits ?? 0 : 0,
    ...(code ? { error: `hourly run exited with code ${code}` } : !fresh ? { error: "hourly run wrote no result" } : {}),
  };
  state.hourlyRunning = null;
  await saveState();
  await heartbeat().catch(() => {});
  // filings and token accounts may be new since the watcher loaded: rebuild its targets
  if (mainWatch) job("watcher-load", () => mainWatch!.load()).catch(() => {});
  // the declared wallets may have moved while the child ran: rule what the watcher saw meanwhile
  const seen = [...deferred.values()];
  deferred.clear();
  if (seen.length) ruleWatched(seen);
}

async function daily() {
  const trigger = "trigger: schedule (daily)";
  try {
    const { discover } = await import("./clerk");
    const r = await discover({ trigger });
    if (r.added.length) {
      // The sweep edits filings/registry.json, so ingest and read run in a fresh process that loads it.
      await child(["ingest"]);
      await child(["read", r.added.join(",")]);
      const { examineFiling, writeRegister } = await import("./examiner");
      for (const s of r.added) await examineFiling(s, { trigger }).catch(() => {});
      await writeRegister();
      const { fileNotices } = await import("./crier");
      await fileNotices({ trigger, only: r.added });
      const { regateAll } = await import("./publish");
      await regateAll();
      await writeRegister();
    }
    state.lastDaily = { at: new Date().toISOString(), added: r.added };
  } catch (e) {
    state.lastDaily = { at: new Date().toISOString(), added: [], error: (e as Error).message.slice(0, 200) };
  }
  await saveState();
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
    await saveState();
    await flushAccounting({ lastJob: "demo" });
  });
}

// ---------------------------------------------------------------- declared wallets on mainnet
let mainWatch: MainnetWatcher | null = null;
const deferred = new Map<string, WatchTarget>();

/** Re-rule the claims whose wallets moved (staged), then seal and publish them with the register. */
function ruleWatched(changed: WatchTarget[]) {
  if (state.hourlyRunning) {
    // the hourly child is staging every filing; rule these after it publishes
    for (const t of changed) deferred.set(t.claimId, t);
    return;
  }
  const bySlug = new Map<string, string[]>();
  for (const t of changed) bySlug.set(t.slug, [...new Set([...(bySlug.get(t.slug) ?? []), t.claimId])]);
  job("mainnet-watch", async () => {
    if (state.hourlyRunning) {
      for (const t of changed) deferred.set(t.claimId, t);
      return;
    }
    const trigger = "trigger: watcher (a declared wallet's token account changed on mainnet)";
    const { examineFiling, writeRegister } = await import("./examiner");
    for (const [slug, only] of bySlug) await examineFiling(slug, { only, stage: true, fresh: true, trigger }).catch(() => {});
    const { sealChanged, sealNotices } = await import("./notary");
    await sealChanged();
    await writeRegister();
    const { fileNotices } = await import("./crier");
    await fileNotices({ trigger, only: [...bySlug.keys()] });
    await sealNotices({ only: [...bySlug.keys()] });
    // new notices give withheld rulings their numbers
    const { regateAll } = await import("./publish");
    await regateAll();
    await writeRegister();
    await flushAccounting({ lastJob: "mainnet-watch" });
  }).catch(() => {});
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
    hourlyRunning: state.hourlyRunning ? { startedAt: state.hourlyRunning.startedAt, minutesLeft: hourlyMinutesLeft() } : null,
    lastHourly: state.lastHourly,
    nextHourly: hourlyAt.toISOString(),
    lastDaily: state.lastDaily,
    nextDaily: dailyAt.toISOString(),
    watcher: watcher?.status() ?? null,
    mainnetWatcher: mainWatch?.status() ?? null,
    lastDemoRun: last ? { id: last.id, sentAt: last.sentAt, verdict: last.verdict, ms: last.ms, error: last.error } : null,
  });
}

async function main() {
  console.log(`sworn daemon ${runId} on ${os.hostname()} · store ${process.env.STORE_DRIVER || "local"}`);
  await loadState();
  await log({
    actor: "scheduler",
    action: "daemon started",
    reason: "trigger: service start (systemd)",
    outputs: `hourly at :05 UTC in its own process (next ${hourlyAt.toISOString()}), daily sweep 03:30 UTC, heartbeat 60 s, demo requests every 3 s, declared wallets on mainnet every 2 min`,
  });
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

  if (!process.argv.includes("--no-mainnet-watch")) {
    mainWatch = new MainnetWatcher(ruleWatched);
    job("mainnet-watch-load", () => mainWatch!.load())
      .then(() => mainWatch?.start())
      .catch(async (e) => {
        mainWatch = null;
        await log({ actor: "watcher", action: "mainnet watcher could not start", reason: "watcher", outputs: (e as Error).message.slice(0, 200) });
      });
  }

  await heartbeat().catch(() => {});
  setInterval(() => heartbeat().catch((e) => console.error("heartbeat", e.message)), 60_000);
  setInterval(() => pollRequests().catch((e) => console.error("requests", e.message)), 3_000);
  setInterval(() => {
    if (Date.now() >= hourlyAt.getTime()) {
      hourlyAt = nextAt(5);
      hourly().catch(() => {});
    }
    if (Date.now() >= dailyAt.getTime()) {
      dailyAt = nextAt(30, 3);
      job("daily", daily).catch(() => {});
    }
  }, 15_000);
  if (process.argv.includes("--hourly-now")) hourly("trigger: manual (daemon started with --hourly-now)").catch(() => {});

  const stop = async () => {
    await watcher?.stop();
    mainWatch?.stop();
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
