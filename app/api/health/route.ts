import { getHealth } from "@/lib/server/data";
import { webBudget } from "@/lib/server/live";

export const revalidate = 30;

export async function GET() {
  const h = await getHealth();
  const web = await webBudget();
  const ageS = h.at ? Math.round((Date.now() - Date.parse(h.at)) / 1000) : null;
  return Response.json({ worker: { ...h, ageSeconds: ageS, stale: ageS === null || ageS > 7200 }, web: { day: web.day, creditsToday: web.credits, capToday: web.cap } }, { headers: { "cache-control": "public, max-age=0, s-maxage=30, stale-while-revalidate=300" } });
}
