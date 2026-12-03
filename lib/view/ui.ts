// Client-safe helpers for the UI (no node imports).
import type { Verdict } from "../core/types";

export const STAMP_WORD: Record<Verdict, string> = {
  holds: "Holds",
  differs: "Differs",
  breached: "Breached",
  changed: "Changed",
  doesnt_add_up: "Doesn't add up",
  cant_check: "Can't check",
  under_review: "Under review",
};

export const VERDICT_LONG: Record<Verdict, string> = {
  holds: "Holds",
  differs: "Differs",
  breached: "Breached",
  changed: "Changed since filing",
  doesnt_add_up: "Doesn't add up",
  cant_check: "Can't check",
  under_review: "Under review",
};

/** Fixed rotation per claim (-2deg to +2deg) so a stamp sits the same way on every load. */
export function rotFor(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.round((((h >>> 0) % 4001) / 1000 - 2) * 10) / 10;
}

export function short(a: string | null | undefined, n = 4): string {
  if (!a) return "";
  return a.length <= n * 2 + 1 ? a : `${a.slice(0, n)}…${a.slice(-n)}`;
}

export const explorerTx = (sig: string, cluster?: string) => `https://explorer.solana.com/tx/${sig}${cluster && cluster !== "mainnet-beta" ? "?cluster=" + cluster : ""}`;
export const explorerAccount = (a: string, cluster?: string) => `https://explorer.solana.com/address/${a}${cluster && cluster !== "mainnet-beta" ? "?cluster=" + cluster : ""}`;

export const CG_API = "https://www.coingecko.com/en/api";
export const GT_SITE = "https://www.geckoterminal.com";

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export const sourceName = (s: string, cluster?: string) => (s === "coingecko" ? "Coingecko API" : s === "solana-rpc" ? `Solana RPC (${cluster === "devnet" ? "devnet" : "mainnet"})` : s === "arithmetic" ? "Arithmetic on the filing" : s === "issuer-docs" ? "The issuer's docs" : "The filing");

/** The fact a declared-wallet row implies, taken from the ruling's own "said", e.g. "holds JTO for this role". */
export function rowClause(said: string | null | undefined): string | null {
  if (!said) return null;
  const m = said.match(/\b((?:holds|stays|is|has|remains|was)\b.*?)\.?$/);
  return m ? m[1] : null;
}

/** A link written twice in a cell, "url (url)", is shown once. */
export const dedupeLink = (s: string) => s.replace(/^(\S+)\s*\(\1\)$/, "$1");

/** Who wrote the filing, worded so it can't be read as who filed a notice. */
export function writtenBy(m: { authoredBy?: string; issuer: string; demo?: boolean }): string {
  if (m.demo) return "Demonstration filing written by Sworn";
  if (m.authoredBy && m.authoredBy !== "Issuer") return `Filing prepared by ${m.authoredBy} from public sources`;
  return `Filing written by ${m.issuer}`;
}

/** An address as groups that each stay on one line: the filing's own spacing if it has any, else runs of 11 characters. */
export function addrGroups(s: string): string[] {
  const parts = s.trim().split(/\s+/).filter(Boolean);
  if (parts.length > 1) return parts;
  const a = parts[0] ?? "";
  if (a.length <= 16) return [a];
  const out: string[] = [];
  for (let i = 0; i < a.length; i += 11) out.push(a.slice(i, i + 11));
  return out;
}

/** "View on Solscan ↗" for an explorer link; the whole URL goes in href and title, never in the text. */
export function explorerLabel(url: string): string {
  const host = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  })();
  const name = /solscan/.test(host) ? "Solscan" : /explorer\.solana/.test(host) ? "Solana Explorer" : /solana\.fm/.test(host) ? "SolanaFM" : /xray/.test(host) ? "XRAY" : host || "the explorer";
  return `View on ${name} ↗`;
}
