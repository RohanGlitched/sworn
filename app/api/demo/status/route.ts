import { freshStore } from "@/lib/core/store";
import { slotFor, type DemoRequest, type DemoRun } from "@/lib/core/demo";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const runParam = new URL(req.url).searchParams.get("run");
  const st = freshStore();
  const [hb, runs, latency, q] = await Promise.all([
    st.readJSON<any>("public", "heartbeat.json"),
    st.readJSON<DemoRun[]>("public", "demo/runs.json"),
    st.readJSON<any>("public", "demo/latency.json"),
    st.readJSON<DemoRequest[]>("state", "demo/requests.json").catch(() => null),
  ]);
  const ageS = hb?.at ? Math.round((Date.now() - Date.parse(hb.at)) / 1000) : null;
  const pending = (q ?? []).filter((r) => r.status === "queued" || r.status === "running");
  const hot = pending.length > 0 || (runs ?? []).some((r) => !/bench/.test(r.trigger) && !r.cureRuledAt && !r.error && r.sentAt && Date.now() - Date.parse(r.sentAt) < 15 * 60_000) || (runs ?? []).some((r) => r.sentAt && Date.now() - Date.parse(r.sentAt) < 3 * 60_000);
  const mine = runParam ? (q ?? []).find((r) => r.id === runParam) ?? null : null;
  const myRun = mine?.runId ? (runs ?? []).find((r) => r.id === mine.runId) ?? null : null;
  return Response.json({
    request: mine ? { id: mine.id, status: mine.status, runId: mine.runId ?? null, why: mine.why ?? null } : null,
    run: myRun,
    serverNow: new Date().toISOString(),
    worker: hb ? { at: hb.at, ageSeconds: ageS, online: ageS !== null && ageS < 180, current: hb.current, watcher: hb.watcher, hourly: hb.hourlyRunning ? `Hourly run in progress, about ${hb.hourlyRunning.minutesLeft ?? "?"} min left (its own process; stagings do not wait for it).` : null } : null,
    slot: slotFor(runs ?? []),
    pending,
    // the worker's machine name is not published; "worker" says the same thing
    runs: (runs ?? []).slice(0, 10).map((r) => ((r as { host?: string }).host ? { ...r, host: "worker" } : r)),
    latency: latency?.host ? { ...latency, host: "worker" } : latency,
  }, { headers: { "cache-control": runParam || hot ? "no-store" : "public, max-age=0, s-maxage=10, stale-while-revalidate=30" } });
}
