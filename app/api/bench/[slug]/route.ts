import { benchFiling } from "@/app/_lib/site";
import { getRegister } from "@/lib/server/data";

export async function generateStaticParams() {
  return (await getRegister()).rows.map((r) => ({ slug: r.meta.slug }));
}

export const revalidate = 300;

/** One filing as the bench replays it: rulings in claim order, each call with its recorded time. */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  if (!/^[a-z0-9-]{1,40}$/.test(slug)) return Response.json({ error: "Send a filing slug, for example /api/bench/jito." }, { status: 400 });
  const f = await benchFiling(slug);
  if (!f) return Response.json({ error: "No ruled filing with that slug. List filings at /api/rulings." }, { status: 404 });
  return Response.json(f, { headers: { "cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=300" } });
}
