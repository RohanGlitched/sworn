import type { Verdict } from "@/lib/core/types";

export interface BenchCall {
  source: "coingecko" | "solana-rpc" | "arithmetic" | "filing" | "issuer-docs";
  name: string;
  ms: number | null;
  cached: boolean;
  slot: number | null;
  status: number | null;
}

export interface BenchRuling {
  claimId: string;
  sect: string;
  quote: string;
  rule: string;
  ruleTitle: string;
  verdict: Verdict;
  headline: string;
  rulingHash: string;
  inSeal: boolean;
  calls: BenchCall[];
}

export interface BenchFiling {
  slug: string;
  issuer: string;
  ticker: string;
  filedDate: string;
  framework: string;
  ttfVersion: string;
  authoredBy: string;
  mint: string;
  sourceUrl: string;
  ruledAt: string;
  runId: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  struck: number;
  sealId: string | null;
  sealCluster: string;
  demo: boolean;
  rulings: BenchRuling[];
}
