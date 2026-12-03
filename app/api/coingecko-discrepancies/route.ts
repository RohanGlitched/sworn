import { getStore } from "@/lib/core/store";

export const revalidate = 300;

/**
 * Where Coingecko's figures and the chain disagree, for Coingecko's data team: non-circulating
 * supply against the declared wallets (C-102), total supply against the mint, and circulating
 * figures implied on a past date. Built by the worker from the published (gated) register: a ruling
 * under review is never listed.
 */
export async function GET() {
  const d = await getStore().readJSON<Record<string, unknown>>("public", "coingecko-discrepancies.json");
  if (!d) return Response.json({ error: "Not built yet." }, { status: 404 });
  return Response.json(d, { headers: { "cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=300" } });
}
