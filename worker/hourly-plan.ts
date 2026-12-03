// Pure planning for the hourly run (no I/O, so it is tested on its own).
//
// What the run owes each filing:
//  - "behind": at least one ruling was made under an older version of its rule than the current
//    one, or the filing's claims changed since the last ruling. These go first, oldest ruling first.
//  - "current": every ruling is on the current rules. It is re-ruled again only once its last
//    ruling is older than FRESH_MS (the wallets that move in between are the watcher's job).
// Filings that are slow (a wallet history to rebuild) form the heavy lane, run on their own with
// their own budget, so a heavy filing can neither starve the light ones nor be starved by them.
import type { Ruling } from "../lib/core/types";

export interface Seen {
  ok: boolean;
  at: string;
  /** How long the last attempt took. */
  ms?: number;
  /** Consecutive runs that ended on a limit without finishing. */
  carried?: number;
}

export interface FilingState {
  slug: string;
  /** When the filing's published ruling set was made (null when it has none). */
  ruledAt: string | null;
  behind: boolean;
  claimsChanged: boolean;
  seen?: Seen;
}

export const FRESH_MS = Number(process.env.SWORN_FRESH_MS || 2 * 3600_000);
/** A filing whose last attempt took longer than this runs in the heavy lane. */
export const HEAVY_MS = Number(process.env.SWORN_HEAVY_MS || 90_000);
/** Hours a stale filing may go before the agent log raises `filing_stale`. */
export const STALE_ALARM_MS = Number(process.env.SWORN_STALE_ALARM_MS || 4 * 3600_000);

/** Rulings made under an older version of their rule than the one in force now. */
export function staleRulings(rulings: Ruling[], current: Map<string, number>): Ruling[] {
  return rulings.filter((r) => {
    const v = current.get(r.rule);
    return v !== undefined && r.ruleVersion < v;
  });
}

const t = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);

/** Behind first, then oldest ruling first; never-ruled filings lead. Ties keep the register order. */
export function examineOrder(states: FilingState[]): string[] {
  const rank = (s: FilingState) => (s.behind || s.claimsChanged || !s.ruledAt ? 0 : 1);
  return states
    .map((s, i) => ({ s, i }))
    .sort((a, b) => rank(a.s) - rank(b.s) || t(a.s.ruledAt) - t(b.s.ruledAt) || a.i - b.i)
    .map((x) => x.s.slug);
}

export interface Plan {
  light: string[];
  heavy: string[];
  /** Current and unchanged: nothing to redo this hour. */
  skipped: string[];
}

export function planHourly(states: FilingState[], now = Date.now(), freshMs = FRESH_MS, heavyMs = HEAVY_MS): Plan {
  const by = new Map(states.map((s) => [s.slug, s]));
  const plan: Plan = { light: [], heavy: [], skipped: [] };
  for (const slug of examineOrder(states)) {
    const s = by.get(slug)!;
    const needs = s.behind || s.claimsChanged || !s.ruledAt || now - t(s.ruledAt) >= freshMs;
    if (!needs) {
      plan.skipped.push(slug);
      continue;
    }
    const heavy = !!s.seen && (!s.seen.ok || (s.seen.ms ?? 0) > heavyMs);
    (heavy ? plan.heavy : plan.light).push(slug);
  }
  return plan;
}

/** Filings whose rulings are still on superseded rules after `alarmMs` (the `filing_stale` alarm). */
export function staleAlarms(states: FilingState[], now = Date.now(), alarmMs = STALE_ALARM_MS): { slug: string; hours: number }[] {
  return states
    .filter((s) => (s.behind || s.claimsChanged) && s.ruledAt && now - t(s.ruledAt) > alarmMs)
    .map((s) => ({ slug: s.slug, hours: Math.round((now - t(s.ruledAt)) / 360_000) / 10 }))
    .sort((a, b) => b.hours - a.hours);
}

/** "3 filings", "1 filing". */
export const nFilings = (n: number) => `${n} filing${n === 1 ? "" : "s"}`;

/** A duration in words: "34 min", "2 h 5 min", "41 s". */
export function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 90) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}
