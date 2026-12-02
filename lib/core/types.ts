// Shared types for the worker and the web app. No runtime code here.

export type ClaimType =
  | "mint_address"
  | "mint_authority"
  | "freeze_authority"
  | "total_supply"
  | "circulating_supply"
  | "supply_at_launch"
  | "burn"
  | "declared_wallet"
  | "declared_address"
  | "wallet_holding"
  | "wallet_lock"
  | "allocation_table"
  | "arithmetic"
  | "vesting_progress"
  | "unlock_schedule"
  | "market_maker_loan"
  | "buyback"
  | "multisig_threshold"
  | "holder_concentration";

export const CLAIM_TYPES: ClaimType[] = [
  "mint_address",
  "mint_authority",
  "freeze_authority",
  "total_supply",
  "circulating_supply",
  "supply_at_launch",
  "burn",
  "declared_wallet",
  "declared_address",
  "wallet_holding",
  "wallet_lock",
  "allocation_table",
  "arithmetic",
  "vesting_progress",
  "unlock_schedule",
  "market_maker_loan",
  "buyback",
  "multisig_threshold",
  "holder_concentration",
];

export interface AllocationRow {
  label: string;
  amount?: number | null;
  percent?: number | null;
}

export interface ClaimValues {
  address?: string | null;
  addresses?: string[] | null;
  role?: string | null;
  controller?: string | null;
  amount?: number | null;
  unit?: string | null;
  percent?: number | null;
  date?: string | null; // YYYY-MM-DD
  asOf?: string | null; // YYYY-MM-DD
  until?: string | null; // YYYY-MM-DD
  cliffMonths?: number | null;
  vestMonths?: number | null;
  startDate?: string | null;
  grant?: number | null;
  counterparty?: string | null;
  termMonths?: number | null;
  m?: number | null;
  n?: number | null;
  stated?: string | null; // "none" | "revoked" | "dao" | "exists" | address etc.
  total?: number | null;
  approximate?: boolean | null;
  rows?: AllocationRow[] | null;
  expression?: string | null;
  tgeAmount?: number | null;
}

export interface Claim {
  id: string; // e.g. acme-c7
  filingId: string;
  slug: string;
  section: string; // "11"
  sub?: string | null; // "(a)"
  quote: string; // verbatim (whitespace-normalised) from the filing
  type: ClaimType;
  subject?: string | null;
  values: ClaimValues;
  commitment: "state" | "forward";
  source: "model" | "rules" | "hand";
  guard: GuardResult;
  // Address spellings as written in the filing, when the guard repaired them.
  writtenAs?: Record<string, string>;
}

export interface GuardResult {
  status: "kept" | "struck";
  checks: { rule: string; ok: boolean; note?: string }[];
}

export type Verdict =
  | "holds"
  | "differs"
  | "breached"
  | "changed"
  | "doesnt_add_up"
  | "cant_check";

export const VERDICT_WORD: Record<Verdict, string> = {
  holds: "Holds",
  differs: "Differs",
  breached: "Breached",
  changed: "Changed since filing",
  doesnt_add_up: "Doesn't add up",
  cant_check: "Can't check",
};

export interface Exhibit {
  letter?: string; // assigned per ruling page
  source: "coingecko" | "solana-rpc" | "arithmetic" | "filing";
  label: string; // plain sentence: what this call shows
  // For HTTP sources: key-free URL. For RPC: method + params.
  url?: string;
  method?: string;
  params?: unknown;
  status?: number;
  ms?: number;
  at: string; // ISO time
  slot?: number;
  sha256?: string; // of the raw response body
  excerpt?: string; // short, human-readable excerpt of the response
  explorer?: string; // explorer link for tx/account
  cached?: boolean;
}

export interface Ruling {
  claimId: string;
  filingId: string;
  slug: string;
  verdict: Verdict;
  rule: string; // verifier code, e.g. W-201
  ruleVersion: number;
  headline: string; // one line for the margin, e.g. "0 XYZ since 3 Mar 2026"
  said: string; // what the filing says (plain)
  shows: string; // what the chain/data shows (plain)
  note?: string;
  tolerance?: string;
  delta?: { tokens?: number; usd?: number; percent?: number };
  explanationRequested: boolean;
  exhibits: Exhibit[];
  slot?: number;
  checkedAt: string;
  rulingHash?: string;
  error?: string; // if a source failed; last good ruling is kept by the examiner
}

export interface FilingMeta {
  slug: string; // jito
  filingId: string;
  issuer: string; // Jito
  ticker: string; // JTO
  framework: string; // B1 | B2
  ttfVersion: string;
  filedDate: string; // YYYY-MM-DD
  status: string; // current | stale
  gaps: string; // "Partial - 4 gaps"
  sourceUrl: string;
  fetched: string;
  coingeckoId: string;
  mint: string;
  decimals?: number;
  tokenProgram?: string;
  demo?: boolean;
}

export interface FilingSection {
  number: string; // "7"
  title: string; // "Initial Allocation"
  part?: string; // "Token Supply"
  instructions?: string;
  body: string; // markdown body without the Instructions block
  subs: { label: string; title: string; body: string }[];
}

export interface RulingSet {
  filingId: string;
  slug: string;
  ruledAt: string;
  runId: string;
  counts: Record<Verdict, number>;
  rulings: Ruling[];
  struck: Claim[];
  priceUsd?: number | null;
  supplyNow?: number | null;
  seal?: { sealId: string; tx?: string; cluster: string; root: string } | null;
}

export interface Notice {
  id: string; // N-0001
  kind: "differs" | "breached" | "doesnt_add_up" | "changed";
  filingId: string;
  slug: string;
  issuer: string;
  ticker: string;
  claimId: string;
  section: string;
  said: string;
  shows: string;
  rule: string;
  createdAt: string;
  rulingHash: string;
  xText: string;
  review: "pending" | "checked";
  demo?: boolean;
  seal?: { tx?: string; cluster: string } | null;
}

export interface LogCall {
  kind: "coingecko" | "solana-rpc" | "vertex" | "fs";
  what: string; // key-free URL or RPC method
  status?: number;
  ms?: number;
  credits?: number;
  cached?: boolean;
  sha256?: string;
}

export interface LogEntry {
  at: string;
  runId: string;
  actor: "clerk" | "reader" | "guard" | "examiner" | "watcher" | "notary" | "crier";
  action: string;
  reason: string; // rule id or trigger, never model text
  subject?: string; // slug / claim id
  calls?: LogCall[];
  outputs?: string;
  cost?: { credits?: number; inputTokens?: number; outputTokens?: number; lamports?: number };
}

export interface Seal {
  id: string; // epoch hour or run id
  root: string;
  count: number;
  leaves: { claimId: string; rulingHash: string }[];
  memo: string;
  cluster: "devnet" | "mainnet-beta";
  tx?: string;
  slot?: number;
  signer?: string;
  at: string;
  error?: string;
}
