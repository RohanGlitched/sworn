import { freshStore } from "@/lib/core/store";
import { slotFor, type DemoRequest, type DemoRun } from "@/lib/core/demo";

export const revalidate = 15;

export async function GET() {
  const st = freshStore();
  const [hb, runs, latency, q] = await Promise.all([
    st.readJSON<any>("public", "heartbeat.json"),
    st.readJSON<DemoRun[]>("public", "demo/runs.json"),
    st.readJSON<any>("public", "demo/latency.json"),
    st.readJSON<DemoRequest[]>("state", "demo/requests.json").catch(() => null),
  ]);
  const ageS = hb?.at ? Math.round((Date.now() - Date.parse(hb.at)) / 1000) : null;
  const pending = (q ?? []).filter((r) => r.status === "queued" || r.status === "running");
  return Response.json({
    worker: hb ? { at: hb.at, ageSeconds: ageS, online: ageS !== null && ageS < 180, current: hb.current, watcher: hb.watcher, hourly: hb.hourlyRunning ? `Hourly run in progress, about ${hb.hourlyRunning.minutesLeft ?? "?"} min left (its own process; stagings do not wait for it).` : null } : null,
    slot: slotFor(runs ?? []),
    pending,
    // the worker's machine name is not published; "worker" says the same thing
    runs: (runs ?? []).slice(0, 10).map((r) => ((r as { host?: string }).host ? { ...r, host: "worker" } : r)),
    latency: latency?.host ? { ...latency, host: "worker" } : latency,
  }, { headers: { "cache-control": "public, max-age=0, s-maxage=15, stale-while-revalidate=300" } });
}
