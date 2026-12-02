// The Solana filings in the register. The clerk's sweep (worker/clerk.ts) appends rows to
// filings/registry.json: Blockworks assetSlug → Coingecko /coins/list platforms.solana → mint.
import rows from "../../filings/registry.json";

export interface RegistryEntry {
  slug: string;
  issuer: string;
  ticker: string;
  coingeckoId: string;
  mint: string;
  cluster?: "mainnet-beta" | "devnet";
  demo?: boolean;
}

export const REGISTRY: RegistryEntry[] = rows as RegistryEntry[];

export const bySlug = (slug: string) => REGISTRY.find((r) => r.slug === slug);
