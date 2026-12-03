import { checkToken } from "@/lib/server/agentapi";

export const revalidate = 60;

/** Other agents call this before a swap: does this token have a filing, what do its rulings say. */
export async function GET(_req: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const r = await checkToken(mint);
  const cors = { "access-control-allow-origin": "*", "cache-control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300" };
  if (!r.ok) return Response.json({ error: r.error }, { status: r.status, headers: cors });
  return Response.json(r.body, { headers: cors });
}
