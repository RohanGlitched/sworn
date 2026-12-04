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
  | "holder_concentration"
  | "term_conflict";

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
  "term_conflict",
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
  // term_conflict: a second passage of the same filing that states the same term differently
  against?: { section: string; quote: string } | null;
  otherDate?: string | null;
  otherMonths?: number | null;
  months?: number | null;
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
  // one allocation table the reader returned as several one-row claims: every row's quote
  parts?: string[];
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
  | "cant_check"
  // Public view only: the ruling has a notice under review, so its verdict and finding are
  // withheld (lib/core/gate.ts). No verifier ever returns it.
  | "under_review";

export const VERDICT_WORD: Record<Verdict, string> = {
  holds: "Holds",
  differs: "Differs",
  breached: "Breached",
  changed: "Changed since filing",
  doesnt_add_up: "Doesn't add up",
  cant_check: "Can't check",
  under_review: "Under review",
};

/** An empty tally of every verdict. */
export const zeroCounts = (): Record<Verdict, number> => ({ holds: 0, differs: 0, breached: 0, changed: 0, doesnt_add_up: 0, cant_check: 0, under_review: 0 });

export interface Exhibit {
  letter?: string; // assigned per ruling page
  // issuer-docs: the issuer's own published documentation, read by a reviewer (context, never the ruling's basis)
  source: "coingecko" | "solana-rpc" | "arithmetic" | "filing" | "issuer-docs";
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
  /** A hashed list of every page of a multi-page read (a transfer walk): its sha256 is the hash of this list. */
  manifest?: { window: string; page: number; at: string; status: number | null; sha256: string | null; cached: boolean; rows: number }[];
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
  /** "coingecko_data": Sworn's check on Coingecko's data (C-102). The ruling has no claim in the filing and no issuer quote. */
  basis?: "coingecko_data";
  tolerance?: string;
  delta?: { tokens?: number; usd?: number; percent?: number };
  explanationRequested: boolean;
  exhibits: Exhibit[];
  slot?: number;
  checkedAt: string;
  rulingHash?: string;
  /** When the newest Coingecko response behind this ruling was read (cached answers keep their original time). Not part of the sealed content. */
  cgAsOf?: string;
  /** Merkle root over the sha256 of every Coingecko response, transaction and filing text the ruling read (lib/core/hash.ts evidenceRootOf). Part of the ruling's sealed content. */
  evidenceRoot?: string;
  error?: string; // if a source failed; last good ruling is kept by the examiner
  // identity: mint identity or "this is a deployed program" (true, but not a substantive check).
  // existence: the address exists but its stated role was not verified (ruled Can't check).
  class?: "identity" | "existence";
  // The sources the verdict needed (a Holds that both the chain and Coingecko confirm lists both).
  decidedBy?: ("chain" | "coingecko" | "filing")[];
  // Token movements of a declared wallet, largest first (W-201 on empty or emptied wallets).
  timeline?: TimelineRow[];
  // Coingecko-decided extras on a declared wallet: outflows since the filing date, in USD.
  moved?: { since: string; transfers: number; tokens: number; usd?: number; toDeclared: number; burned?: number; capped: boolean } | null;
  // Public view only: the notice that withholds this ruling while it is under review.
  withheld?: { notice: string } | null;
}

export interface TimelineRow {
  at: string; // ISO
  tx: string;
  change: number; // signed, tokens
  balanceAfter: number;
  counterparty?: string | null;
  counterpartyDeclared?: string | null; // role of the counterparty when it is a declared wallet
  counterpartyAccount?: string | null; // the token account the tokens landed in (or came from)
  // A counterparty that is an account of a program is named by its program, never called a wallet:
  // "a claim distributor (program 9R2C…)", "Magna (vesting)".
  counterpartyName?: string | null;
  counterpartyProgram?: string | null;
  kind?: "burn"; // a burn has no receiver
  via?: string; // the program that moved it, when known ("Streamflow Cancel")
}

export interface FilingMeta {
  slug: string; // jito
  filingId: string;
  issuer: string; // Acme
  ticker: string; // ACM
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
  authoredBy?: string; // "Issuer" | "Blockworks"
  cluster?: "mainnet-beta" | "devnet";
}

/** Who wrote the filing, in the words every page and notice uses. */
export function authorLine(m: { authoredBy?: string; issuer: string; demo?: boolean }): string {
  if (m.demo) return "Demonstration filing written by Sworn";
  if (m.authoredBy && m.authoredBy !== "Issuer") return `Filing prepared by ${m.authoredBy} from public sources`;
  return `Filing by ${m.issuer}`;
}

export const STANDING_DISCLAIMER =
  "A Sworn ruling is an automated comparison of a published filing with public chain and market data. It is not a legal finding, an audit opinion or investment advice.";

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
  findings?: Findings;
}

/** Coingecko-decided findings that are not claims of the filing (shown apart from rulings). */
export interface Findings {
  topHolders?: {
    at: string;
    exhibit: Exhibit;
    undeclared: { rank: number; address: string; label: string | null; amount: number; percent: number; usd?: number }[];
    declaredInTop: number;
    checked: number;
  } | null;
  supplyBreakdown?: {
    at: string;
    exhibit: Exhibit;
    cgWallets: number; // non_circulating_wallets Coingecko lists
    declared: { address: string; role: string; balance: number | null }[];
    cgNonCirculating: number | null;
    declaredSum: number;
    cgCirculating?: number | null;
    cgTotal?: number | null;
    impliedNonCirculating?: number | null; // Coingecko total − circulating
  } | null;
  /**
   * C-102: the non-circulating supply Coingecko implies (total − circulating) against the sum the
   * wallets this filing declares as locked, team, treasury or reserve hold on chain now.
   */
  nonCirculating?: {
    at: string;
    rule: "C-102";
    verdict: "holds" | "differs" | "cant_check";
    headline: string;
    shows: string;
    cgTotal: number | null;
    cgCirculating: number | null;
    impliedNonCirculating: number | null;
    declaredSum: number;
    wallets: { address: string; role: string; balance: number | null }[];
    gap: number | null;
    gapPercentOfSupply: number | null;
    gapUsd: number | null;
    exhibits: Exhibit[];
  } | null;
  /** Coingecko's supply figures against the chain's (a data-quality note for Coingecko, not a finding about the issuer). */
  cgVsChain?: {
    at: string;
    chainSupply: number | null;
    cgTotal: number | null;
    cgCirculating: number | null;
    totalGapPercent: number | null;
    /** Chains Coingecko lists this coin on (its `platforms`). More than one: its total_supply counts them all, the mint is one chain. */
    platforms?: string[];
    multichain?: boolean;
    exhibits: Exhibit[];
  } | null;
}

export interface Notice {
  id: string; // N-0001 (real) or D-0001 (demonstration)
  formerId?: string; // the number it had before demonstration notices got their own series
  kind: "differs" | "breached" | "doesnt_add_up" | "changed";
  filingId: string;
  slug: string;
  issuer: string;
  ticker: string;
  claimId: string;
  claimKey?: string; // slug|rule|sha256(quote): stable across re-extraction
  quote?: string;
  section: string;
  said: string;
  shows: string;
  rule: string;
  createdAt: string;
  rulingHash: string;
  xText: string;
  review: "pending" | "checked";
  demo?: boolean;
  seal?: { tx?: string; cluster: string; memo?: string; at?: string } | null;
  finding?: string; // the ruling headline, e.g. "0 XYZ since 3 Mar 2026"
  authoredBy?: string;
  status?: "open" | "withdrawn" | "cured"; // cured: a demonstration breach put back
  underReview?: boolean; // public view only: a real notice not yet checked by hand
  revisedAt?: string;
  revision?: string;
  priorSeals?: { tx?: string; cluster: string; memo?: string; at?: string; rulingHash?: string }[];
  withdrawnAt?: string;
  withdrawnReason?: string;
  /** Public view only: a notice withdrawn before any hand check; its text stays private (hash sealed). */
  stub?: boolean;
  withdrawalSeal?: { tx?: string; cluster: string; memo?: string } | null;
  /** Earlier withdrawal seals, kept when the recorded reason was corrected and sealed again. */
  priorWithdrawalSeals?: { tx?: string; cluster: string; memo?: string }[];
  reasonCorrectedAt?: string;
  ruleMoved?: string; // a real notice whose ruling no longer matches: held open for a hand check
  issuerNotifiedAt?: string | null; // posting needs review "checked" and 48 h after this
  /** Where the issuer replies: a public GitHub issue from the template. No email address is kept anywhere. */
  issuerChannel?: { label: string; url: string };
  latency?: { txAt?: string; detectedAt?: string; ruledAt?: string; noticeAt?: string; sealedAt?: string; ms?: number } | null;
}

/** May this notice leave the register (X text shown)? Hand-checked and 48 h after the issuer was told. */
export function postable(n: Notice, now = Date.now()): { ok: boolean; why: string } {
  if (n.status === "withdrawn") return { ok: false, why: "Withdrawn. It must not be posted." };
  if (n.status === "cured") return { ok: false, why: "Cured: the demonstration breach was put back." };
  if (n.demo) return { ok: true, why: "Demonstration notice about Sworn's own devnet token." };
  if (n.review !== "checked") return { ok: false, why: "Not for posting yet: it needs a hand check first." };
  if (!n.issuerNotifiedAt) return { ok: false, why: "Not for posting yet: the issuer has not been sent the notice." };
  const t = new Date(n.issuerNotifiedAt).getTime() + 48 * 3600_000;
  if (now < t) return { ok: false, why: `Not for posting yet: the issuer has until ${new Date(t).toISOString().slice(0, 16).replace("T", " ")} UTC to reply.` };
  return { ok: true, why: "Checked by hand; the issuer was told 48 h or more ago." };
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
  actor: "clerk" | "reader" | "guard" | "examiner" | "watcher" | "notary" | "crier" | "scheduler" | "critic";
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
  /** An open leaf names its claim and ruling hash; a leaf held for hand-check is only { leaf, held: true } (lib/core/hash.ts maskSeal). */
  leaves: { claimId?: string; rulingHash?: string; leaf?: string; held?: boolean }[];
  memo: string;
  /** An older seal ordered by claim id that holds a claim for hand-check lists no leaves (the order would place the held claim). */
  leavesWithheld?: boolean;
  cluster: "devnet" | "mainnet-beta";
  tx?: string;
  slot?: number;
  signer?: string;
  at: string;
  error?: string;
}
