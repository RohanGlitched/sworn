import "server-only";
import type { LogEntry } from "../core/types";
import { getLog, getLogDays } from "./data";

export function endpointOf(kind: string, what: string): string {
  if (kind !== "coingecko") return what.split(" ")[0];
  return what
    .replace(/\?.*/, "")
    .replace(/\/[1-9A-HJ-NP-Za-km-z]{32,44}/g, "/{address}")
    .replace(/\/coins\/(?!markets)[a-z0-9-]+/, "/coins/{id}")
    .replace(/\d{2}-\d{2}-\d{4}/, "{date}");
}

/** Calls made (not served from cache), grouped by endpoint, across every logged day. */
export async function callStats() {
  const days = await getLogDays();
  const all: LogEntry[] = [];
  for (const d of days) all.push(...(await getLog(d)));
  const by: Record<string, { kind: string; endpoint: string; calls: number; cached: number; credits: number; last?: string; lastStatus?: number }> = {};
  let credits = 0;
  for (const e of all)
    for (const c of e.calls ?? []) {
      const ep = endpointOf(c.kind, c.what);
      const k = c.kind + " " + ep;
      const row = (by[k] ??= { kind: c.kind, endpoint: ep, calls: 0, cached: 0, credits: 0 });
      if (c.cached) row.cached++;
      else {
        row.calls++;
        row.credits += c.credits ?? 0;
        credits += c.credits ?? 0;
      }
      if (!row.last || e.at > row.last) {
        row.last = e.at;
        row.lastStatus = c.status;
      }
    }
  const tokens = all.reduce((s, e) => ({ i: s.i + (e.cost?.inputTokens ?? 0), o: s.o + (e.cost?.outputTokens ?? 0) }), { i: 0, o: 0 });
  const lamports = all.reduce((s, e) => s + (e.cost?.lamports ?? 0), 0);
  return { rows: Object.values(by).sort((a, b) => b.calls - a.calls), credits, tokens, lamports, entries: all.length, days };
}

export async function lastEntryOf(actor: LogEntry["actor"]) {
  for (const d of await getLogDays()) {
    const l = await getLog(d);
    for (let i = l.length - 1; i >= 0; i--) if (l[i].actor === actor) return { e: l[i], day: d, idx: i };
  }
  return null;
}
