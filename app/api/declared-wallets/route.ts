import { getStore } from "@/lib/core/store";

export const revalidate = 300;

/** Every filing's declared wallets with balances now: what a data provider needs for non-circulating supply. */
export async function GET() {
  const d = await getStore().readJSON<any>("public", "declared-wallets.json");
  if (!d) return Response.json({ error: "Not built yet." }, { status: 404 });
  return Response.json({ ...d, attribution: "Balances: Solana mainnet RPC. Non-circulating wallets: Coingecko /coins/{id}/supply_breakdown." }, { headers: { "cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=300" } });
}
