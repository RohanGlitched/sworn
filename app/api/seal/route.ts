import { getSeal } from "@/lib/server/data";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSeal();
  if (!s) return Response.json({ error: "Not sealed yet." }, { status: 404 });
  return Response.json(s, { headers: { "cache-control": "public, max-age=60" } });
}
