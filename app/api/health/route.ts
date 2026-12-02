import { getHealth } from "@/lib/server/data";
import { webBudget } from "@/lib/server/live";

export const dynamic = "force-dynamic";

export async function GET() {
  const h = await getHealth();
  const web = await webBudget();
  const ageS = h.at ? Math.round((Date.now() - Date.parse(h.at)) / 1000) : null;
  return Response.json({ worker: { ...h, ageSeconds: ageS, stale: ageS === null || ageS > 7200 }, web: { day: web.day, creditsToday: web.credits, capToday: web.cap } });
}
