import { freshStore } from "@/lib/core/store";

// Answered by the CDN: the function runs at most once per 15 s, whoever polls.
export const revalidate = 15;
const CACHE = { "cache-control": "public, max-age=0, s-maxage=15, stale-while-revalidate=300" };

/** The worker's heartbeat, trimmed to what the site shows: is the agent awake, and when does it run next. */
export async function GET() {
  const hb = await freshStore().readJSON<Record<string, any>>("public", "heartbeat.json");
  return Response.json(awakeFrom(hb), { headers: CACHE });
}

function awakeFrom(hb: Record<string, any> | null) {
  if (!hb?.at) return { at: null, ageSeconds: null, online: false };
  const ageSeconds = Math.round((Date.now() - Date.parse(hb.at)) / 1000);
  return {
    at: hb.at,
    ageSeconds,
    online: ageSeconds < 180,
    current: hb.current ?? null,
    lastHourly: hb.lastHourly ?? null,
    hourlyRunning: hb.hourlyRunning ?? null,
    nextHourly: hb.nextHourly ?? null,
    lastDaily: hb.lastDaily ?? null,
    nextDaily: hb.nextDaily ?? null,
    watcher: hb.watcher ? { mode: hb.watcher.mode ?? null, lastPollAt: hb.watcher.lastPollAt ?? null, lastEventAt: hb.watcher.lastEventAt ?? null } : null,
    lastDemoRun: hb.lastDemoRun ? { id: hb.lastDemoRun.id, sentAt: hb.lastDemoRun.sentAt, verdict: hb.lastDemoRun.verdict, ms: hb.lastDemoRun.ms } : null,
  };
}
