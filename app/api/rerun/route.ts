import { ipAllowed, runClaims } from "@/lib/server/live";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: { slug?: string; claimId?: string } = {};
  try {
    body = await req.json();
  } catch {}
  const { slug, claimId } = body;
  if (!slug || !claimId || !/^[a-z0-9-]{1,40}$/.test(slug) || !/^[a-z0-9-]{1,60}$/.test(claimId)) {
    return Response.json({ error: "Send a filing slug and a claim id." }, { status: 400 });
  }
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (!(await ipAllowed(ip))) return Response.json({ error: "You have used today's re-runs from this address. The hourly worker keeps re-checking the stored claims." }, { status: 429 });
  try {
    for await (const r of runClaims(slug, [claimId])) {
      if (r.timedOut) return Response.json({ error: r.reason, timedOut: true, ruling: r.ruling }, { status: 504 });
      return Response.json({ ruling: r.ruling, live: r.live, reason: r.reason });
    }
    return Response.json({ error: "No such claim in this filing." }, { status: 404 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
