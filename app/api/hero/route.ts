import { heroRun, HERO_CLAIMS } from "@/lib/server/live";

export const dynamic = "force-dynamic";

/** SSE: the landing sheet's six claims, ruled now (one shared run per 60 s). */
export async function GET(req: Request) {
  const run = heroRun();
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (event: string, data: unknown) => ctrl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      send("start", { claims: HERO_CLAIMS, startedAt: new Date(run.at).toISOString() });
      let i = 0;
      const deadline = Date.now() + 25_000;
      while (!req.signal.aborted) {
        while (i < run.results.length) send("ruling", run.results[i++]);
        if (run.done || Date.now() > deadline) break;
        await new Promise<void>((res) => {
          run.waiters.push(res);
          setTimeout(res, 1000);
        });
      }
      send("done", { count: i, timedOut: !run.done });
      ctrl.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" } });
}
