import { getSeal } from "@/lib/server/data";

export const revalidate = 60;

export async function GET() {
  const s = await getSeal();
  if (!s) return Response.json({ error: "Not sealed yet." }, { status: 404 });
  return Response.json(s, { headers: { "cache-control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300" } });
}
