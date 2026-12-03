import { getRegister } from "@/lib/server/data";

export const revalidate = 60;

export async function GET() {
  const reg = await getRegister();
  return Response.json(
    { at: reg.at, filings: reg.rows.map((r) => ({ slug: r.meta.slug, issuer: r.meta.issuer, ticker: r.meta.ticker, mint: r.meta.mint, filedDate: r.meta.filedDate, counts: r.counts, ruledAt: r.ruledAt, url: `/api/rulings/${r.meta.slug}` })) },
    { headers: { "cache-control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300" } },
  );
}
