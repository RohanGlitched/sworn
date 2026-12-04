// The hourly job. Three phases, each normally its own child process of the daemon
// (`worker/run.ts hourly --lane=light|heavy|seal`), so the demonstration queue and the watchers
// keep their own lane and a slow filing can never hold the others:
//   light : filings that need a re-ruling and whose last attempt was quick (a cache and a few reads)
//   heavy : filings that are slow (a wallet's whole history to rebuild) or ran out of time before,
//           with a bigger limit each; each finished transfer window is checkpointed to disk, so a
//           filing that is stopped resumes at the next unread window, not from the start
//   seal  : seal and publish the register, notices and their seals; raise `filing_stale` if any
//           ruling is still on superseded rules
// Within a lane the order is: filings behind the current rules first, oldest ruling first. A filing
// whose rulings are all on the current rules and under two hours old is skipped (the watcher
// re-rules the wallets that move in between). `hourlyRun()` with no lane runs all three in order.
import { flushCaches, log, store, totals } from "./context";
import type { FilingMeta, RulingSet } from "../lib/core/types";
import { DeadlineError, withDeadline } from "../lib/core/deadline";
import { VERIFIERS } from "../lib/core/verifiers";
import type { ClaimsFile } from "./reader";
import { duration, nFilings, planHourly, staleAlarms, staleRulings, type FilingState, type Seen } from "./hourly-plan";

export { examineOrder } from "./hourly-plan";

/** One filing never holds the run: past this its last good ruling is kept, its progress is on disk, and the next filing starts. */
export const FILING_LIMIT_MS = Number(process.env.SWORN_FILING_LIMIT_MS || 5 * 60_000);
/** The heavy lane gives each filing longer (it is the lane for exactly those). */
export const HEAVY_FILING_LIMIT_MS = Number(process.env.SWORN_HEAVY_FILING_LIMIT_MS || 24 * 60_000);

/** Credits this run may spend: what is left of the month's share, spread over the hours left, with room for a full refresh. */
export function runCapFor(used: number, share: number, now = new Date()): number {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  const hoursLeft = Math.max(1, (end - now.getTime()) / 3600_000);
  const perHour = Math.max(0, share - used) / hoursLeft;
  return Math.round(Math.min(300, Math.max(15, perHour * 3)));
}

/** Time a lane may spend on filings; past it the rest keep their last ruling and go first next hour. */
export const LANE_BUDGET_MS = { light: Number(process.env.SWORN_LIGHT_BUDGET_MS || 12 * 60_000), heavy: Number(process.env.SWORN_RUN_BUDGET_MS || 48 * 60_000) };

export type Lane = "all" | "light" | "heavy" | "seal";

interface Acc {
  startedAt: string;
  filings: number;
  skipped: string[];
  carried: string[];
  failed: string[];
  credits: number;
}
const ACC_KEY = "daemon/hourly-run.json";

/** What each filing needs this hour: its published or staged ruling set against the rules in force. */
export async function filingStates(index: FilingMeta[], seen: Record<string, Seen>): Promise<FilingState[]> {
  const cur = new Map(VERIFIERS.map((v) => [v.code, v.version]));
  const out: FilingState[] = [];
  for (const m of index) {
    const staged = await store.readJSON<RulingSet>("state", `staged/rulings/${m.filingId}.json`).catch(() => null);
    const pub = await store.readJSON<RulingSet>("public", `rulings/${m.filingId}.json`).catch(() => null);
    const set = staged && (!pub || staged.ruledAt > pub.ruledAt) ? staged : pub;
    const claims = await store.readJSON<ClaimsFile>("public", `claims/${m.filingId}.json`).catch(() => null);
    const ruled = new Set((set?.rulings ?? []).map((r) => r.claimId));
    const claimsChanged = !!claims && claims.kept.some((c) => !ruled.has(c.id));
    out.push({ slug: m.slug, ruledAt: set?.ruledAt ?? null, behind: !!set && staleRulings(set.rulings, cur).length > 0, claimsChanged, seen: seen[m.slug] });
  }
  return out;
}

export async function hourlyRun(only?: string[], trigger = process.env.SWORN_TRIGGER || "trigger: schedule (hourly)", lane: Lane = "all") {
  const runStartedAt = process.env.SWORN_RUN_STARTED || new Date().toISOString();
  if (!process.env.CG_RUN_CAP) {
    const credits = (await store.readJSON<Record<string, number>>("state", "credits.json").catch(() => null)) ?? {};
    const cap = runCapFor(credits[new Date().toISOString().slice(0, 7)] ?? 0, Number(process.env.CG_MONTHLY_SHARE || 60000));
    process.env.CG_RUN_CAP = String(cap);
    if (lane === "all" || lane === "light") await log({ actor: "scheduler", action: `Coingecko cap for this run: ${cap} credits`, reason: "what is left of the monthly share, spread over the hours left" });
  }
  const readAcc = async (): Promise<Acc> => {
    const a = await store.readJSON<Acc>("state", ACC_KEY).catch(() => null);
    return a && a.startedAt === runStartedAt && lane !== "all" && lane !== "light" ? a : { startedAt: runStartedAt, filings: 0, skipped: [], carried: [], failed: [], credits: 0 };
  };
  const acc = await readAcc();
  const trace = { trigger };
  if (lane === "all" || lane === "light") await runLane("light", only, acc, trace);
  if (lane === "all" || lane === "heavy") await runLane("heavy", only, acc, trace);
  acc.credits += totals.cgCredits; // this process's spend, before run.ts flushes it
  totals.cgCredits = 0;
  await store.writeJSON("state", ACC_KEY, acc).catch(() => {});
  if (lane !== "all" && lane !== "seal") return { filings: acc.filings, sealId: null as string | null, noticesAdded: 0, withheld: 0, acc };

  const { sealChanged, sealNotices } = await import("./notary");
  await sealChanged();
  const { writeRegister } = await import("./examiner");
  await writeRegister();
  const { fileNotices } = await import("./crier");
  const notices = await fileNotices({ trigger });
  await sealNotices();
  // the notices just filed give withheld rulings their numbers; the register is rebuilt on the gated sets
  const { regateAll } = await import("./publish");
  const g = await regateAll();
  await writeRegister();
  await staleCheck(acc);
  const seal = await store.readJSON<{ id: string }>("public", "seals/latest.json");
  return { filings: acc.filings, sealId: seal?.id ?? null, noticesAdded: notices.added.length, withheld: g.withheld, acc };
}

/** Examine one lane's filings, in order, until the lane's budget is used. */
async function runLane(lane: "light" | "heavy", only: string[] | undefined, acc: Acc, trace: { trigger: string }) {
  const { examineFiling } = await import("./examiner");
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  const seen = (await store.readJSON<Record<string, Seen>>("state", "daemon/examined.json").catch(() => null)) ?? {};
  const states = await filingStates(index, seen);
  const plan = planHourly(states);
  const mine = (lane === "light" ? plan.light : plan.heavy).filter((s) => !only || only.includes(s));
  if (lane === "light") acc.skipped = plan.skipped.filter((s) => !only || only.includes(s));
  const budget = LANE_BUDGET_MS[lane];
  const limit = lane === "heavy" ? HEAVY_FILING_LIMIT_MS : FILING_LIMIT_MS;
  if (lane === "light" || mine.length) await log({ actor: "scheduler", action: `${lane} lane: ${nFilings(mine.length)} to re-rule${lane === "light" && plan.skipped.length ? `, ${plan.skipped.length} current and unchanged` : ""}`, reason: `behind the current rules first, oldest ruling first; budget ${duration(budget)}, ${duration(limit)} per filing`, outputs: mine.join(", ") || undefined });
  const t0 = Date.now();
  const carried: string[] = [];
  for (const slug of mine) {
    // A filing starts only if it can get a useful slice of what is left, and never runs past the lane's budget
    // (the daemon kills a phase that overruns its own limit, which loses the seal's turn).
    const left = budget - (Date.now() - t0);
    if (left < 120_000) {
      carried.push(slug);
      continue;
    }
    const s0 = Date.now();
    const n0 = { cgMs: totals.cgMs, rpcMs: totals.rpcMs, cg: totals.cgLive, rpc: totals.rpcLive };
    // where a filing's time went: network time on each source, and how many live (not cached) calls
    const spent = () => `${Math.round((Date.now() - s0) / 1000)} s in all; ${totals.cgLive - n0.cg} live Coingecko calls (${Math.round((totals.cgMs - n0.cgMs) / 1000)} s), ${totals.rpcLive - n0.rpc} live Solana RPC calls (${Math.round((totals.rpcMs - n0.rpcMs) / 1000)} s)`;
    try {
      await withDeadline(Math.min(limit, left), "examining " + slug, () => examineFiling(slug, { trigger: trace.trigger, stage: true, only: undefined }));
      acc.filings++;
      seen[slug] = { ok: true, at: new Date().toISOString(), ms: Date.now() - s0 };
    } catch (e) {
      const prev = seen[slug];
      if (e instanceof DeadlineError) {
        // not a failure: the filing ran out of time and its progress is on disk
        seen[slug] = { ok: false, at: new Date().toISOString(), ms: Date.now() - s0, carried: (prev?.carried ?? 0) + 1 };
        carried.push(slug);
        await log({ actor: "examiner", action: "carried over (time limit for this filing)", reason: `${trace.trigger} · its last ruling stays and its progress is kept on disk, so the next run resumes it`, subject: slug, outputs: `${(e as Error).message} ${spent()}.` });
      } else {
        seen[slug] = { ok: false, at: new Date().toISOString(), ms: Date.now() - s0, carried: prev?.carried };
        acc.failed.push(slug);
        await log({ actor: "examiner", action: "run failed; last good ruling kept", reason: `${trace.trigger} · job isolation (one token's failure never stops the fleet)`, subject: slug, outputs: (e as Error).message });
      }
    }
    flushCaches(); // checkpoint: what this filing read is on disk even if the next one is killed
    await store.writeJSON("state", "daemon/examined.json", seen).catch(() => {});
  }
  acc.carried.push(...carried);
  if (carried.length) await log({ actor: "scheduler", action: `${nFilings(carried.length)} carried over to the next run (time budget)`, reason: `the ${lane} lane's budget (${duration(budget)}) or a filing's own limit ran out; they keep their last ruling and go first next run`, outputs: carried.join(", ") });
}

/** Rulings still on superseded rules (or claims never ruled) after the run: the `filing_stale` alarm. */
async function staleCheck(acc: Acc) {
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  const seen = (await store.readJSON<Record<string, Seen>>("state", "daemon/examined.json").catch(() => null)) ?? {};
  const states = (await filingStates(index, seen)).map((s) => ({ ...s, ruledAt: s.ruledAt }));
  const rows = staleAlarms(states);
  const behind = states.filter((s) => s.behind || s.claimsChanged).length;
  await store.writeJSON("state", "daemon/stale.json", { at: new Date().toISOString(), behind, rows });
  if (rows.length) await log({ actor: "scheduler", action: `alarm: filing_stale (${nFilings(rows.length)})`, reason: "rulings still on superseded rule versions after this run", outputs: rows.map((r) => `${r.slug} ${r.hours} h`).join(", ") + (acc.carried.length ? ` · carried over: ${acc.carried.join(", ")}` : "") });
}
