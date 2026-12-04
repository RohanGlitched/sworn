import "server-only";
// Live checks from the web app: the landing sheet's six claims and "Re-run this check".
// Same verifiers and fetchers as the worker. Coingecko spend is capped per UTC day.
import path from "node:path";
import { onCgCall } from "../core/cg";
import { Fetchers } from "../core/fetchers";
import { failedRead, routeClaim, type VerifyCtx } from "../core/verifiers";
import { hashRulingObject } from "../core/hash";
import { getPublicIds } from "../core/pubids";
import { cg, cgPaths } from "../core/cg";
import { getStore, dataRoot } from "../core/store";
import { filingAnswerText, tgeDateFrom } from "../core/filing";
import type { Claim, FilingMeta, Ruling, RulingSet } from "../core/types";
import type { FilingContext } from "../core/verifiers";
import { getFiling } from "./data";
import { DeadlineError, withDeadline } from "../core/deadline";
import { asksExplanation, HELD, withheldRuling } from "../core/publication";

export const HERO_SLUG = "jito";
/** The six claims the landing sheet checks live (SPEC §6.7): a truthful mix. */
export const HERO_CLAIMS = ["jito-9ff0b4", "jito-8a237b", "jito-248506", "jito-db79df"];

const DAILY_CAP = () => Number(process.env.RERUN_DAILY_CAP || 600); // Coingecko credits per UTC day for web checks
const PER_IP_CAP = () => Number(process.env.RERUN_PER_IP_CAP || 20); // re-runs per IP per UTC day

const g = globalThis as any;
const acct: { day: string; credits: number; calls: number; perIp: Record<string, number>; loaded: boolean } =
  g.__swornAcct ?? (g.__swornAcct = { day: "", credits: 0, calls: 0, perIp: {}, loaded: false });

const today = () => new Date().toISOString().slice(0, 10);
const ACCT_KEY = "web-credits.json";

async function loadAcct() {
  if (acct.loaded && acct.day === today()) return;
  acct.loaded = true;
  const s = await getStore().readJSON<Record<string, { credits: number; calls: number }>>("state", ACCT_KEY);
  acct.day = today();
  acct.credits = s?.[acct.day]?.credits ?? 0;
  acct.calls = s?.[acct.day]?.calls ?? 0;
  acct.perIp = {};
}
async function saveAcct() {
  try {
    const st = getStore();
    const s = (await st.readJSON<Record<string, { credits: number; calls: number }>>("state", ACCT_KEY)) ?? {};
    s[acct.day] = { credits: acct.credits, calls: acct.calls };
    await st.writeJSON("state", ACCT_KEY, s);
  } catch {
    // read-only file systems: the in-memory count still enforces the cap
  }
}

// One listener per bundled copy of the Coingecko client; the tally itself is shared.
{
  onCgCall((r) => {
    if (r.cached) return;
    if (acct.day !== today()) {
      acct.day = today();
      acct.credits = 0;
      acct.calls = 0;
      acct.perIp = {};
    }
    acct.credits += r.credits;
    acct.calls++;
  });
}

export async function webBudget() {
  await loadAcct();
  return { day: acct.day, credits: acct.credits, calls: acct.calls, cap: DAILY_CAP(), left: Math.max(0, DAILY_CAP() - acct.credits) };
}

export async function ipAllowed(ip: string): Promise<boolean> {
  await loadAcct();
  const n = acct.perIp[ip] ?? 0;
  if (n >= PER_IP_CAP()) return false;
  acct.perIp[ip] = n + 1;
  return true;
}

async function priceOf(id: string): Promise<number | null> {
  const r = await cg<any>(cgPaths.simplePrice([id]), "Price (USD)");
  return r.ok ? r.data?.[id]?.usd ?? null : null;
}

export const hashRuling = (r: Ruling) => hashRulingObject(r as any, getPublicIds());

export interface LiveResult {
  claimId: string;
  ruling: Ruling;
  live: boolean; // false when the stored ruling was served (cap reached or a source failed)
  reason?: string;
  /** The check ran past its time limit (60 s); the stored ruling is shown. */
  timedOut?: boolean;
}

export const RERUN_LIMIT_MS = 60_000;

/**
 * Run claims of one filing now. Yields each result as it lands, in the order given.
 * When the day's Coingecko cap is spent, yields the stored rulings with live=false.
 */
export async function* runClaims(slug: string, claimIds: string[]): AsyncGenerator<LiveResult> {
  const f = await getFiling(slug);
  if (!f || !f.claims) throw new Error("No such filing: " + slug);
  const stored = f.rulings;
  const budget = await webBudget();
  const storedOf = (id: string) => stored?.rulings.find((r) => r.claimId === id) ?? null;
  if (budget.left <= 0) {
    for (const id of claimIds) {
      const r = storedOf(id);
      if (r) yield { claimId: id, ruling: r, live: false, reason: "Today's live-check budget is spent. Showing the stored ruling." };
    }
    return;
  }
  const meta = f.meta as FilingMeta;
  const devnet = meta.cluster === "devnet";
  const fx = devnet ? new Fetchers({ fresh: true, rpcUrl: process.env.NOTARY_RPC_URL || "https://api.devnet.solana.com", noCg: true }) : new Fetchers({ fresh: false });
  const context = await getStore().readJSON<FilingContext>("public", `context/${slug}.json`);
  const ctx: VerifyCtx = { meta, claims: f.claims.kept, fx, priceUsd: devnet ? null : await priceOf(meta.coingeckoId), tgeDate: tgeDateFrom(f.blocks), now: new Date(), context, text: filingAnswerText(f.blocks) };
  for (const id of claimIds) {
    const c = f.claims.kept.find((x: Claim) => x.id === id);
    if (!c) continue;
    // a claim whose notice is under review is never re-run in public: its finding stays withheld
    const held = storedOf(id);
    if (held?.verdict === "under_review") {
      yield { claimId: id, ruling: held, live: false, reason: "Under review: this claim's notice is published only after a hand check and 48 hours' notice to the issuer." };
      continue;
    }
    const v = routeClaim(c);
    try {
      const d = await withDeadline(RERUN_LIMIT_MS, "This check", () => v.run(c, ctx));
      // A source that failed to answer (no Coingecko key here, cap spent) must not replace a stored ruling with a Can't check.
      const prior = storedOf(id);
      if (failedRead(d) && prior && prior.verdict !== "cant_check") {
        yield { claimId: id, ruling: prior, live: false, reason: "A source did not answer here. Showing the stored ruling of " + prior.checkedAt + "." };
        continue;
      }
      const r: Ruling = { claimId: c.id, filingId: meta.filingId, slug, rule: v.code, ruleVersion: v.version, checkedAt: new Date().toISOString(), ...d };
      r.rulingHash = hashRuling(r);
      // The publication gate applies to a fresh result as it does to a stored one: a finding that
      // asks the issuer for an explanation is not shown until its notice is checked by hand.
      if (asksExplanation(r)) {
        yield { claimId: id, ruling: withheldRuling(r, HELD), live: false, reason: "Under review: a finding on this claim is published only after a hand check and 48 hours' notice to the issuer." };
        continue;
      }
      yield { claimId: id, ruling: r, live: true };
    } catch (e) {
      if (e instanceof DeadlineError) {
        const last = storedOf(id);
        if (last) yield { claimId: id, ruling: last, live: false, timedOut: true, reason: "This check took longer than 60 seconds, so it was stopped. Showing the stored ruling of " + last.checkedAt + "." };
        continue;
      }
      const last = storedOf(id);
      if (last) yield { claimId: id, ruling: { ...last, error: (e as Error).message }, live: false, reason: "A source did not answer. Showing the stored ruling of " + last.checkedAt + "." };
    }
  }
  void saveAcct();
}

// ---- hero cache: one live run per 60 s, shared by everyone who opens the page ----
interface HeroRun {
  at: number;
  results: LiveResult[];
  done: boolean;
  waiters: (() => void)[];
}
export function heroRun(): HeroRun {
  const cur: HeroRun | undefined = g.__swornHero;
  if (cur && (!cur.done || Date.now() - cur.at < 60_000)) return cur;
  const run: HeroRun = { at: Date.now(), results: [], done: false, waiters: [] };
  g.__swornHero = run;
  (async () => {
    try {
      for await (const r of runClaims(HERO_SLUG, HERO_CLAIMS)) {
        run.results.push(r);
        run.waiters.splice(0).forEach((w) => w());
      }
    } catch (e) {
      console.error("[hero]", (e as Error).message);
    } finally {
      run.done = true;
      run.at = Date.now();
      run.waiters.splice(0).forEach((w) => w());
    }
  })();
  return run;
}

export function storedFallback(set: RulingSet | null, id: string) {
  return set?.rulings.find((r) => r.claimId === id) ?? null;
}

export const dataDir = () => path.join(dataRoot(), "public");
