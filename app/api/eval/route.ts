import { getStore } from "@/lib/core/store";

export const revalidate = 300;

/** The evaluation: control arm (no-tools model against Sworn), live injection run, reader recall. Misses included. */
export async function GET() {
  const e = await getStore().readJSON<unknown>("public", "eval.json");
  if (!e) return Response.json({ error: "Not published yet." }, { status: 404 });
  return Response.json(e, { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=600" } });
}
