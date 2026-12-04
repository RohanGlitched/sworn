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
import { flushAccounting, inJobContext, jobRunId, log, runId, store } from "./context";
import { hourlyAlarm, hourlyMissedAlarm, lastSlot, type Alarm } from "./daemon-alarm";
import { checkDeadline, DeadlineError, withDeadline } from "../lib/core/deadline";
import { demoKeysPresent, demoToken, reactToChange, slot, stageAndCure, runs, warmLock } from "./demo";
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
  /** Filings current and unchanged, left alone this run. */
  skipped?: number;
  /** Filings carried over to the next run (a time limit). */
  carried?: number;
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
  jobs: 0,
  hourlyRunning: null as null | { startedAt: string; pid?: number },
  /** When an hourly run last began, and how many times the current slot has been tried (survives restarts). */
  lastBeganAt: null as null | string,
  slotTries: null as null | { slot: number; n: number },
};

const STATE_KEY = "daemon/state.json";
async function saveState() {
  await store.writeJSON("state", STATE_KEY, { lastHourly: state.lastHourly, lastDaily: state.lastDaily, lastDemo: state.lastDemo, lastBeganAt: state.lastBeganAt, slotTries: state.slotTries }).catch(() => {});
}
async function loadState() {
  const s = await store.readJSON<Partial<typeof state>>("state", STATE_KEY).catch(() => null);
  if (s?.lastHourly) state.lastHourly = s.lastHourly;
  if (s?.lastDaily) state.lastDaily = s.lastDaily;
  if (s?.lastDemo) state.lastDemo = s.lastDemo;
  if (s?.lastBeganAt) state.lastBeganAt = s.lastBeganAt;
  if (s?.slotTries) state.slotTries = s.slotTries;
}

/** Minutes the running hourly child probably has left, from the last run's duration. */
function hourlyMinutesLeft(): number | null {
  if (!state.hourlyRunning) return null;
  const typical = state.lastHourly?.ms ?? 20 * 60_000;
  return Math.max(1, Math.round((typical - (Date.now() - Date.parse(state.hourlyRunning.startedAt))) / 60_000));
}

// ---------------------------------------------------------------- the queue: three lanes
// One job at a time inside a lane, the lanes side by side: the demonstration (and the devnet
// watcher) never waits behind a mainnet re-rule or the daily sweep. Every job has a hard time
// limit; every RPC and Coingecko call inside it reads the same deadline and stops with it.
type Lane = "demo" | "watch" | "daily";
const lanes: Record<Lane, { chain: Promise<unknown>; current: string | null; phase: string | null; ctl: AbortController | null }> = {
  demo: { chain: Promise.resolve(), current: null, phase: null, ctl: null },
  watch: { chain: Promise.resolve(), current: null, phase: null, ctl: null },
  daily: { chain: Promise.resolve(), current: null, phase: null, ctl: null },
};
const laneOf = (name: string): Lane => (/^(demo|warm|watcher)$/.test(name) ? "demo" : name === "daily" ? "daily" : "watch");
const LIMIT_MS: Record<string, number> = { demo: 4 * 60_000, warm: 3 * 60_000, watcher: 4 * 60_000, "mainnet-watch": 10 * 60_000, "watcher-load": 5 * 60_000, "mainnet-watch-load": 5 * 60_000, daily: 90 * 60_000 };
const currentJob = () => lanes.demo.current ?? lanes.watch.current ?? lanes.daily.current;

function job<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const L = lanes[laneOf(name)];
  const next = L.chain.then(async () => {
    L.current = name;
    L.phase = null;
    L.ctl = new AbortController();
    const limit = LIMIT_MS[name] ?? 10 * 60_000;
    // each job's log entries form their own run, named by the job ("watcher", "demo", "daily")
    const run = jobRunId(/^(mainnet-watch|watcher)/.test(name) ? "watcher" : name);
    try {
      return await withDeadline(limit, name, () => inJobContext(run, fn), L.ctl);
    } catch (e) {
      if (e instanceof DeadlineError) {
        await log({ runId: run, actor: "scheduler", action: `job "${name}" stopped`, reason: "job time limit", outputs: `${(e as Error).message} Its work is picked up by the next run; nothing else was waiting on it.` }).catch(() => {});
      }
      throw e;
    } finally {
      L.current = null;
      L.phase = null;
      L.ctl = null;
      state.jobs++;
    }
  });
  L.chain = next.catch(() => {});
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
function child(args: string[], env: Record<string, string> = {}, limitMs = 90 * 60_000): Promise<number> {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [...process.execArgv, "worker/run.ts", ...args], { cwd: process.cwd(), env: { ...process.env, ...env }, stdio: "inherit" });
    if (args[0] === "hourly" && state.hourlyRunning) state.hourlyRunning.pid = p.pid;
    // a child that outlives its limit is killed: it can never hold the schedule
    const timer = setTimeout(() => {
      console.error(`child ${args[0]} passed its ${Math.round(limitMs / 60_000)} min limit; killing it`);
      p.kill("SIGKILL");
    }, limitMs);
    p.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code ?? 1);
    });
  });
}

/** The hourly run in its own process, so the queue (demonstration, watchers) never waits on it. */
async function hourly(trigger = "trigger: schedule (hourly)") {
  if (state.hourlyRunning) return;
  // The hourly run re-rules every filing, so a watcher re-rule has nothing the hourly won't redo:
  // it is stopped (unless it is already sealing), and the hourly waits at most 2 minutes for the
  // lane to clear. The schedule is never held by the watcher.
  const w = lanes.watch;
  // a watcher load is short and the watcher cannot start without it: it is waited for, never aborted
  if (w.current && w.phase !== "seal" && !/load$/.test(w.current)) {
    await log({ actor: "scheduler", action: `stopped "${w.current}" so the hourly run can start`, reason: "the hourly run re-rules every filing and takes the register's seal; a watcher job never holds it" }).catch(() => {});
    w.ctl?.abort();
  }
  for (let i = 0; i < 120 && w.current; i++) await new Promise((r) => setTimeout(r, 1_000));
  const t0 = Date.now();
  state.hourlyRunning = { startedAt: new Date(t0).toISOString() };
  state.lastBeganAt = new Date(t0).toISOString();
  await saveState();
  await heartbeat().catch(() => {});
  // Three phases, one process each, one after the other (the VM has 2 GB: the disk caches are
  // loaded once per process). A phase that is killed or fails never stops the next: the seal phase
  // always runs, so what the earlier phases staged is sealed and published.
  const env = { SWORN_TRIGGER: trigger, SWORN_RUN_STARTED: new Date(t0).toISOString() };
  let code = 0;
  for (const [lane, limit] of [["light", 20], ["heavy", 55], ["seal", 15]] as const) {
    const c = await child(["hourly", `--lane=${lane}`], env, limit * 60_000);
    if (c) {
      code = code || c;
      console.error(`hourly ${lane} phase exited with code ${c}`);
    }
  }
  const r = await store.readJSON<Partial<LastHourly>>("state", "daemon/last-hourly.json").catch(() => null);
  const fresh = !!r?.at && Date.parse(r.at) >= t0;
  state.lastHourly = {
    startedAt: new Date(t0).toISOString(),
    at: new Date().toISOString(),
    ms: Date.now() - t0,
    filings: fresh ? r!.filings ?? 0 : 0,
    reruled: fresh ? r!.reruled ?? r!.filings ?? 0 : 0,
    skipped: fresh ? r!.skipped : undefined,
    carried: fresh ? r!.carried : undefined,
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
  if (!watcher || lanes.demo.current) return;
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
    await flushAccounting({ lastJob: "demo", lastTrigger: "trigger: request from /demo (Stage the breach)" });
  }).catch(async (e) => {
    // a stuck or failed run is closed out on the request, never left "running"
    const q4 = (await store.readJSON<DemoRequest[]>("state", "demo/requests.json").catch(() => null)) ?? [];
    const me = q4.find((x) => x.id === next.id);
    if (me && me.status === "running") {
      me.status = "done";
      me.why = (e as Error).message.slice(0, 200);
      await store.writeJSON("state", "demo/requests.json", q4).catch(() => {});
    }
  });
}

// ---------------------------------------------------------------- declared wallets on mainnet
let mainWatch: MainnetWatcher | null = null;
/** Set while the mainnet watcher is not polling (never started, or its load keeps failing). */
let mainWatchDownSince: string | null = null;
let mainWatchLastError = "";
/** Load the watcher's targets and start it. A failed load is retried with a growing pause until it works. */
async function startMainWatch() {
  mainWatchDownSince = new Date().toISOString();
  for (let attempt = 0; ; attempt++) {
    try {
      const w = mainWatch ?? (mainWatch = new MainnetWatcher(ruleWatched));
      await job("mainnet-watch-load", () => w.load());
      w.start();
      mainWatchDownSince = null;
      mainWatchLastError = "";
      return;
    } catch (e) {
      mainWatchLastError = (e as Error).message.slice(0, 200);
      await log({ actor: "watcher", action: "mainnet watcher could not load; will retry", reason: "watcher", outputs: `${mainWatchLastError} (attempt ${attempt + 1})` }).catch(() => {});
      await new Promise((r) => setTimeout(r, Math.min(30_000 * 2 ** attempt, 10 * 60_000)));
    }
  }
}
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
    lanes.watch.phase = "examine";
    const { examineFiling, writeRegister } = await import("./examiner");
    for (const [slug, only] of bySlug) await examineFiling(slug, { only, stage: true, fresh: true, trigger }).catch((e) => {
      if (e instanceof DeadlineError) throw e;
    });
    checkDeadline(); // a stopped job never reaches the seal
    lanes.watch.phase = "seal"; // from here the hourly run waits for it: the seal and the register go out together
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
    await flushAccounting({ lastJob: "mainnet-watch", lastTrigger: trigger });
  }).catch(() => {});
}

// ---------------------------------------------------------------- heartbeat and alarms
let lastAlarmKey = "";
async function publishAlarm(a: Alarm | null) {
  const key = a ? `${a.kind}|${a.since}` : "";
  if (key === lastAlarmKey) return;
  lastAlarmKey = key;
  const h = (await store.readJSON<Record<string, any>>("public", "health.json").catch(() => null)) ?? {};
  await store.writeJSON("public", "health.json", { ...h, alarm: a, alarmCheckedAt: new Date().toISOString() }).catch(() => {});
  if (a) await log({ actor: "scheduler", action: `alarm: ${a.kind.replace("_", " ")}`, reason: "hourly watchdog", outputs: a.message }).catch(() => {});
}

/** `filing_stale`: rulings still on superseded rule versions for hours (written by the hourly seal phase). */
let staleRead = { at: 0, alarm: null as Alarm | null };
async function staleAlarm(): Promise<Alarm | null> {
  if (Date.now() - staleRead.at < 5 * 60_000) return staleRead.alarm;
  const s = await store.readJSON<{ at: string; behind: number; rows: { slug: string; hours: number }[] }>("state", "daemon/stale.json").catch(() => null);
  const alarm: Alarm | null = s?.rows?.length ? { kind: "filing_stale", since: s.at, message: `${s.rows.length} filing${s.rows.length === 1 ? "" : "s"} still ruled under superseded rules for more than ${staleHoursLabel()} h: ${s.rows.slice(0, 6).map((r) => `${r.slug} (${r.hours} h)`).join(", ")}${s.rows.length > 6 ? ", ..." : ""}.` } : null;
  staleRead = { at: Date.now(), alarm };
  return alarm;
}
/** The daily sweep could not read the filing pages (written by clerk.discover). */
async function clerkAlarm(): Promise<Alarm | null> {
  const c = await store.readJSON<{ at: string; kind: Alarm["kind"] | null; message?: string }>("state", "daemon/clerk.json").catch(() => null);
  return c?.kind && c.message ? { kind: c.kind, since: c.at, message: c.message } : null;
}
const staleHoursLabel = () => String(Number(process.env.SWORN_STALE_ALARM_MS || 4 * 3600_000) / 3600_000);

function mainWatchAlarm(): Alarm | null {
  if (process.argv.includes("--no-mainnet-watch")) return null;
  const since = mainWatchDownSince;
  const polled = mainWatch?.status().lastPollAt;
  // down: the load keeps failing, or it started but has not polled for 10 minutes (polls are every 2)
  if (since && Date.now() - Date.parse(since) > 10 * 60_000) return { kind: "mainnet_watcher_down", since, message: `The mainnet watcher has not been running since ${since.slice(11, 16)} UTC${mainWatchLastError ? ` (${mainWatchLastError})` : ""}.` };
  if (!since && polled && Date.now() - Date.parse(polled) > 10 * 60_000) return { kind: "mainnet_watcher_down", since: polled, message: `The mainnet watcher last polled at ${polled.slice(11, 16)} UTC.` };
  return null;
}

/** Watcher status and per-filing freshness, merged into public/health.json (served by /api/health). */
let extrasAt = 0;
async function publishHealthExtras() {
  if (Date.now() - extrasAt < 5 * 60_000) return;
  extrasAt = Date.now();
  const index = (await store.readJSON<{ slug: string; filingId: string; demo?: boolean }[]>("public", "filings/index.json").catch(() => null)) ?? [];
  const staleRows = (await store.readJSON<{ rows?: { slug: string }[] }>("state", "daemon/stale.json").catch(() => null))?.rows ?? [];
  const behind = new Set(staleRows.map((r) => r.slug));
  const filings: Record<string, { lastRuledAt: string | null; behind: boolean }> = {};
  for (const m of index) {
    if (m.demo) continue;
    const set = await store.readJSON<{ ruledAt?: string }>("public", `rulings/${m.filingId}.json`).catch(() => null);
    filings[m.slug] = { lastRuledAt: set?.ruledAt ?? null, behind: behind.has(m.slug) };
  }
  const st = mainWatch?.status();
  const h = (await store.readJSON<Record<string, any>>("public", "health.json").catch(() => null)) ?? {};
  await store
    .writeJSON("public", "health.json", {
      ...h,
      mainnetWatcher: { alive: !!st && !mainWatchDownSince, mode: "mainnet, read-only", downSince: mainWatchDownSince, lastError: mainWatchLastError || null, ...(st ?? {}) },
      freshness: {
        rule: "Every filing is re-ruled every hour, filings behind the current rules first and oldest ruling first. A filing whose ruling is current and under 2 hours old is skipped. Filings with long wallet histories are finished in a second lane over several runs; a ruling on superseded rules for more than 4 hours raises the filing-stale alarm. A declared wallet's balance change re-rules its claim within minutes.",
        freshMs: 2 * 3600_000,
        staleAlarmMs: Number(process.env.SWORN_STALE_ALARM_MS || 4 * 3600_000),
        updatedAt: new Date().toISOString(),
        filings,
      },
    })
    .catch(() => {});
}

async function heartbeat() {
  const last = (await runs())[0];
  const alarm = mainWatchAlarm() ?? hourlyMissedAlarm(Date.now(), state.lastBeganAt, state.hourlyRunning, Date.parse(startedAt)) ?? hourlyAlarm(Date.now(), state.lastHourly?.startedAt ?? null, state.hourlyRunning, state.lastHourly?.ms ?? 10 * 60_000) ?? (await staleAlarm()) ?? (await clerkAlarm());
  await publishAlarm(alarm);
  await publishHealthExtras().catch(() => {});
  await store.writeJSON("public", "heartbeat.json", {
    alarm,
    hourlyDueAt: new Date(lastSlot()).toISOString(),
    lanes: { demo: lanes.demo.current, watch: lanes.watch.current, daily: lanes.daily.current },
    at: new Date().toISOString(),
    host: process.env.SWORN_HOST_LABEL || os.hostname(),
    runId,
    startedAt,
    uptimeS: Math.round(process.uptime()),
    current: currentJob(),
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
      // Every change of the lock's token account, staged or not, is handled here: the staged demo only sends
      // the transactions and reads what this reaction recorded (worker/demo.ts reactToChange).
      const trigger = `trigger: watcher (team token account changed, seen by ${src})`;
      const react = async () => {
        const r = await reactToChange(src, trigger);
        await flushAccounting({ lastJob: "watcher", lastTrigger: trigger });
        return r;
      };
      // a staged run holds the demo lane while it waits for this reaction, so the reaction runs beside it
      if (lanes.demo.current) inJobContext(jobRunId("watcher"), react).catch(() => {});
      else job("watcher", react).catch(() => {});
    });
    await watcher.start().catch(async (e) => {
      watcher = null;
      await log({ actor: "watcher", action: "could not start", reason: "watcher", outputs: (e as Error).message.slice(0, 200) });
    });
    job("warm", warmLock).catch(() => {});
  } else await log({ actor: "watcher", action: "not started", reason: "the demonstration token or its keys are not on this machine" });

  if (!process.argv.includes("--no-mainnet-watch")) startMainWatch().catch(() => {});

  await heartbeat().catch(() => {});
  setInterval(() => heartbeat().catch((e) => console.error("heartbeat", e.message)), 60_000);
  setInterval(() => pollRequests().catch((e) => console.error("requests", e.message)), 3_000);
  setInterval(() => {
    if (Date.now() >= hourlyAt.getTime()) hourlyAt = nextAt(5);
    // The slot is due and has not run: fire it (within 15 s of :05), or catch it up at once after a restart,
    // a deploy or a killed run: never wait for the next :05. At most two tries per slot.
    const slot = lastSlot();
    const done = !!state.lastHourly && Date.parse(state.lastHourly.startedAt ?? state.lastHourly.at) >= slot;
    if (!state.hourlyRunning && !done && process.uptime() > 25 && (state.slotTries?.slot !== slot || state.slotTries.n < 2)) {
      state.slotTries = { slot, n: state.slotTries?.slot === slot ? state.slotTries.n + 1 : 1 };
      hourly(Date.now() - slot < 90_000 ? "trigger: schedule (hourly)" : "trigger: catch-up (the scheduled run did not start)").catch(() => {});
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
