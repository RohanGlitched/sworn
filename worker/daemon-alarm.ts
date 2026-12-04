// Pure helpers of the daemon's hourly watchdog (no side effects, so they are tested on their own).
/** The most recent scheduled hourly slot (:05 UTC) that is not in the future. */
export function lastSlot(now = Date.now()): number {
  const d = new Date(now);
  d.setUTCMinutes(5, 0, 0);
  if (d.getTime() > now) d.setUTCHours(d.getUTCHours() - 1);
  return d.getTime();
}
export interface Alarm {
  kind: "hourly_late" | "hourly_missed" | "mainnet_watcher_down" | "hourly_overrunning" | "filing_stale" | "clerk_blocked" | "clerk_unreadable";
  since: string;
  message: string;
}
/** An hourly run more than 10 minutes late, or running for more than 3 times its usual length. */
export function hourlyAlarm(now: number, lastStartedAt: string | null, running: { startedAt: string } | null, typicalMs: number): Alarm | null {
  const slot = lastSlot(now);
  if (running) {
    const ran = now - Date.parse(running.startedAt);
    if (ran > Math.max(3 * typicalMs, 20 * 60_000)) return { kind: "hourly_overrunning", since: running.startedAt, message: `The hourly run has been going for ${Math.round(ran / 60_000)} min (usually ${Math.max(1, Math.round(typicalMs / 60_000))}).` };
    return null;
  }
  const started = lastStartedAt ? Date.parse(lastStartedAt) : 0;
  if (now - slot > 10 * 60_000 && started < slot) return { kind: "hourly_late", since: new Date(slot).toISOString(), message: `The ${new Date(slot).toISOString().slice(11, 16)} UTC hourly run has not started (${Math.round((now - slot) / 60_000)} min late).` };
  return null;
}

/** No hourly lane has begun for 75 minutes (not running now): the schedule itself is broken. */
export function hourlyMissedAlarm(now: number, lastBeganAt: string | null, running: unknown, startedMs = 0): Alarm | null {
  if (running) return null;
  const began = lastBeganAt ? Date.parse(lastBeganAt) : 0;
  const age = now - Math.max(began, startedMs);
  if (age > 75 * 60_000) return { kind: "hourly_missed", since: new Date(Math.max(began, startedMs) + 75 * 60_000).toISOString(), message: `No hourly run has started for ${Math.round(age / 60_000)} min (the schedule is due every 60).` };
  return null;
}
