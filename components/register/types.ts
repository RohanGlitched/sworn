import type { Verdict } from "@/lib/core/types";

/** How the register groups a filing: by what its rulings ask of the issuer. */
export type Group = "explain" | "review" | "changed" | "clean" | "unruled";

export const GROUPS: { k: Group; label: string; note: string }[] = [
  { k: "explain", label: "Asks the issuer to explain", note: "A ruling found something the issuer is asked to explain." },
  { k: "review", label: "Under review", note: "A notice is waiting for a hand check and 48 hours' notice to the issuer." },
  { k: "changed", label: "Changed since filing", note: "True when filed; the chain has moved since. Nothing is asked." },
  { k: "clean", label: "No findings", note: "Every ruled claim holds or can't be checked." },
  { k: "unruled", label: "Not ruled yet", note: "Waiting for the next run." },
];

export interface RegClaim {
  id: string;
  rule: string;
  ruleTitle: string;
  verdict: Verdict;
  /** For a withheld ruling this is only "Under review (N-…)". */
  headline: string;
}

export interface RegItem {
  slug: string;
  no: number;
  issuer: string;
  ticker: string;
  filedDate: string;
  framework: string;
  ttfVersion: string;
  blockworks: boolean;
  sourceUrl: string;
  strip: Verdict[];
  counts: Record<Verdict, number> | null;
  claims: number;
  explain: number;
  review: number;
  changed: number;
  ruledAt: string | null;
  hasWallets: boolean;
  openNotices: number;
  reviewNotices: number;
  struck: number;
  tally: string;
  priceUsd: number | null;
  undeclaredHolders: number;
  group: Group;
  top: RegClaim[];
}
