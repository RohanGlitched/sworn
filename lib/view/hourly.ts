// The heartbeat's hourly run, in words. Client-safe: used by the server pages and by Awake.

export interface HourlyRun {
  at: string; // when it finished
  startedAt?: string | null;
  ms?: number | null;
  filings?: number | null;
  reruled?: number | null;
  sealId?: string | null;
  credits?: number | null;
  error?: string | null;
}
export interface AwakeInfo {
  at: string | null;
  current?: string | null;
  lastHourly?: HourlyRun | null;
  hourlyRunning?: { startedAt: string; minutesLeft?: number | null } | null;
  nextHourly?: string | null;
  nextDaily?: string | null;
}

export const hhmm = (iso?: string | null) => (iso ? iso.slice(11, 16) + " UTC" : "");
const mins = (ms?: number | null) => (ms ? `${Math.max(1, Math.round(ms / 60000))} min` : "");

/** The hourly run in words: the last one that completed, or the one in progress, or what runs. Never more than the heartbeat shows. */
export function hourlyLine(hb: AwakeInfo | null): string {
  if (!hb) return "";
  const parts: string[] = [];
  const h = hb.lastHourly && typeof hb.lastHourly === "object" ? hb.lastHourly : null;
  if (h?.at) {
    const start = h.startedAt ?? (h.ms ? new Date(Date.parse(h.at) - h.ms).toISOString() : null);
    const what = [h.reruled != null ? `${h.reruled} re-ruled` : h.filings != null ? `${h.filings} filings` : "", (h as any).skipped != null ? `${(h as any).skipped} unchanged` : "", (h as any).carried ? `${(h as any).carried} carried over` : "", h.sealId ? `sealed as ${h.sealId}` : ""].filter(Boolean).join(", ");
    parts.push(`Last hourly run ${start ? hhmm(start) + " to " : "ended "}${hhmm(h.at)}${what ? `: ${what}` : ""}${h.error ? ` (ended with an error: ${h.error})` : ""}.`);
  }
  if (hb.hourlyRunning?.startedAt) parts.push(`An hourly run started at ${hhmm(hb.hourlyRunning.startedAt)}${hb.hourlyRunning.minutesLeft != null ? `, about ${hb.hourlyRunning.minutesLeft} min left` : ""}.`);
  if (!h?.at && !hb.hourlyRunning) parts.push("Each hourly run re-rules every filing whose rulings are older than 2 h or on older rules, and seals what changed; none has completed since the worker last started.");
  if (hb.nextHourly && !hb.hourlyRunning) parts.push(`Next at ${hhmm(hb.nextHourly)}${h?.ms ? `; the last took ${mins(h.ms)}` : ""}.`);
  return parts.join(" ");
}
