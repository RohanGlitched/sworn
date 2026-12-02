import { canWrite, freshStore } from "@/lib/core/store";
import { slotFor, type DemoRequest, type DemoRun } from "@/lib/core/demo";

export const dynamic = "force-dynamic";

const g = globalThis as any;
const perIp: Record<string, { day: string; n: number }> = g.__swornDemoIp ?? (g.__swornDemoIp = {});

/** Queue one "Stage the breach" request for the worker. The worker enforces the same rules. */
export async function POST(req: Request) {
  if (!canWrite()) return Response.json({ error: "This deployment serves read-only files, so it can't queue a staging." }, { status: 503 });
  const st = freshStore();
  const hb = await st.readJSON<{ at: string; watcher: unknown; current?: string | null; hourlyRunning?: { minutesLeft: number | null } | null }>("public", "heartbeat.json");
  const age = hb?.at ? Date.now() - Date.parse(hb.at) : Infinity;
  if (age > 3 * 60_000 || !hb?.watcher) return Response.json({ error: "The worker that runs the demonstration is not answering right now, so nothing was staged." }, { status: 503 });
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const day = new Date().toISOString().slice(0, 10);
  const mine = perIp[ip]?.day === day ? perIp[ip] : (perIp[ip] = { day, n: 0 });
  if (mine.n >= 5) return Response.json({ error: "Five stagings a day from one address. The log keeps every earlier run." }, { status: 429 });
  const runs = (await st.readJSON<DemoRun[]>("public", "demo/runs.json")) ?? [];
  const q = (await st.readJSON<DemoRequest[]>("state", "demo/requests.json")) ?? [];
  const waiting = q.find((r) => r.status === "queued" || r.status === "running");
  if (waiting) return Response.json({ queued: false, request: waiting, why: "A staging is already queued or running." }, { status: 409 });
  const free = slotFor(runs);
  if (!free.ok) return Response.json({ queued: false, why: free.why, nextAt: free.nextAt }, { status: 429 });
  const r: DemoRequest = { id: "R-" + Date.now().toString(36), at: new Date().toISOString(), status: "queued" };
  await st.writeJSON("state", "demo/requests.json", [...q.slice(-99), r]);
  mine.n++;
  return Response.json({ queued: true, request: r, note: busyNote(hb) });
}

/** What the worker is doing besides the demonstration, in words for the page. */
function busyNote(hb: { current?: string | null; hourlyRunning?: { minutesLeft: number | null } | null } | null): string | null {
  const parts: string[] = [];
  if (hb?.hourlyRunning) parts.push(`Hourly run in progress, about ${hb.hourlyRunning.minutesLeft ?? "?"} min left. It runs in its own process, so the staging does not wait for it.`);
  if (hb?.current && hb.current !== "demo") parts.push(`The worker finishes its current job (${hb.current}) first; that usually takes under a minute.`);
  return parts.join(" ") || null;
}
