// mainwatch: follows the token accounts of the wallets the real filings declare (their W-201
// claims) on Solana mainnet, read-only. One getMultipleAccounts call every 2 minutes covers all
// of them; nothing is ever signed or sent. A balance change re-rules that one claim (staged),
// and the daemon then seals and publishes it together with the register.
import { getTokenBalance, rpc, short } from "../lib/core/rpc";
import { nOf } from "../lib/core/numbers";
import type { Claim, FilingMeta } from "../lib/core/types";
import { jobRunId, log, store, takeCalls, untrackCalls } from "./context";
import type { LogCall } from "../lib/core/types";
import { tokenAmount } from "./watcher";
import { isMaterial } from "./materiality";
import type { RulingSet } from "../lib/core/types";

export interface WatchTarget {
  slug: string;
  claimId: string;
  role: string;
  owner: string;
  mint: string;
  account: string;
  last: string | null; // raw amount, as a string
  /** Raw amount when this claim was last ruled: changes are measured from here, so slow dust adds up. */
  ruledRaw: string | null;
  /** The raw amount seen at the previous poll: a change is ruled only once it has held for two polls. */
  prevRaw: string | null;
  decimals: number;
  supply: number | null; // tokens, from the last ruling
  priceUsd: number | null;
}

const POLL_MS = 120_000;
const MIN_GAP_MS = 60 * 60_000; // one claim is re-ruled at most every hour
const GLOBAL_GAP_MS = 15 * 60_000; // and the watcher re-rules (and seals) at most once every 15 minutes

export class MainnetWatcher {
  targets: WatchTarget[] = [];
  lastPollAt: string | null = null;
  lastChangeAt: string | null = null;
  changes = 0;
  dustIgnored = 0;
  /** Wallets whose token accounts could not be read at the last load (their earlier targets were kept). */
  loadFailed = 0;
  private lastRuleAt = 0;
  errors = 0;
  private timer: NodeJS.Timeout | null = null;
  private ruledAt = new Map<string, number>();

  constructor(private onChange: (changed: WatchTarget[]) => void) {}

  /** Find the token accounts of every declared holding wallet (one read per wallet). */
  async load() {
    const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
    const out: WatchTarget[] = [];
    let failed = 0;
    for (const m of index) {
      if (m.demo || !m.mint) continue;
      const claims = await store.readJSON<{ kept: Claim[] }>("public", `claims/${m.filingId}.json`);
      const set = await store.readJSON<RulingSet>("public", `rulings/${m.filingId}.json`).catch(() => null);
      for (const c of claims?.kept ?? []) {
        const a = c.values?.address as string | undefined;
        if (c.type !== "declared_wallet" || !a || a === m.mint) continue;
        let bal: Awaited<ReturnType<typeof getTokenBalance>>["bal"] = null;
        // a failed read is never "no token accounts": it is retried, and the previous targets are kept if it still fails
        for (let attempt = 0; attempt < 3 && !bal; attempt++) {
          if (attempt) await new Promise((r) => setTimeout(r, 2000 * attempt));
          bal = (await getTokenBalance(a, m.mint).catch(() => ({ bal: null }))).bal;
        }
        if (!bal) {
          failed++;
          out.push(...this.targets.filter((t) => t.claimId === c.id && t.owner === a));
          continue;
        }
        for (const acc of bal?.accounts ?? []) out.push({ slug: m.slug, claimId: c.id, role: String(c.values?.role ?? "wallet"), owner: a, mint: m.mint, account: acc.pubkey, last: acc.raw.toString(), ruledRaw: acc.raw.toString(), prevRaw: acc.raw.toString(), decimals: acc.decimals ?? 0, supply: set?.supplyNow ?? null, priceUsd: set?.priceUsd ?? null });
      }
    }
    this.targets = out.slice(0, 200);
    this.loadFailed = failed;
    takeCalls(); // the per-wallet reads above are summarised, not listed one by one (load runs in the daemon's queue)
    await log({
      runId: jobRunId("watcher"),
      calls: [],
      actor: "watcher",
      action: `watching ${nOf(this.targets.length, "token account")} of declared wallets on mainnet`,
      reason: "the wallets real filings declare, read-only; one getMultipleAccounts call every 2 minutes; a change re-rules that claim; rebuilt after every hourly run",
      outputs: `${nOf(new Set(this.targets.map((t) => t.claimId)).size, "claim")} in ${nOf(new Set(this.targets.map((t) => t.slug)).size, "filing")}${failed ? `; ${nOf(failed, "wallet")} could not be read (earlier accounts kept)` : ""}`,
    });
  }

  start() {
    const tick = async () => {
      await this.poll().catch(() => this.errors++);
      this.timer = setTimeout(tick, POLL_MS);
    };
    this.timer = setTimeout(tick, POLL_MS);
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
  }

  async poll() {
    const changed: WatchTarget[] = [];
    // this poll's own calls: the shared call list may hold another job's calls at this moment
    const mine: LogCall[] = [];
    for (let i = 0; i < this.targets.length; i += 100) {
      const chunk = this.targets.slice(i, i + 100);
      const r = await rpc<any>("getMultipleAccounts", [chunk.map((t) => t.account), { encoding: "base64", commitment: "confirmed" }], `Watched token accounts (${chunk.length})`, { ttlMs: 1 });
      mine.push({ kind: "solana-rpc", what: "getMultipleAccounts", ms: r.exhibit.ms, cached: false, sha256: r.exhibit.sha256, status: r.ok ? 200 : 0 });
      untrackCalls((c) => c.what === "getMultipleAccounts" && c.sha256 === r.exhibit.sha256);
      if (!r.ok || !r.result) {
        this.errors++;
        return;
      }
      (r.result.value ?? []).forEach((v: any, k: number) => {
        const t = chunk[k];
        const amt = v?.data?.[0] ? tokenAmount(Buffer.from(v.data[0], "base64")) : 0n;
        const now = (amt ?? 0n).toString();
        const settled = now === t.prevRaw; // unchanged since the previous poll: the move has landed
        t.prevRaw = now;
        t.last = now;
        if (now === t.ruledRaw || !settled) return;
        const scale = 10 ** t.decimals;
        const m = isMaterial({ ruled: Number(t.ruledRaw ?? "0") / scale, now: Number(now) / scale, supply: t.supply, priceUsd: t.priceUsd });
        if (m.material) changed.push(t);
        else this.dustIgnored++;
      });
    }
    this.lastPollAt = new Date().toISOString();
    const due = changed.filter((t) => Date.now() - (this.ruledAt.get(t.claimId) ?? 0) > MIN_GAP_MS);
    if (!due.length || Date.now() - this.lastRuleAt < GLOBAL_GAP_MS) return;
    this.lastRuleAt = Date.now();
    for (const t of due) {
      this.ruledAt.set(t.claimId, Date.now());
      t.ruledRaw = t.last; // the balance this ruling will see; later changes are measured from it
    }
    this.changes += due.length;
    this.lastChangeAt = this.lastPollAt;
    await log({
      actor: "watcher",
      action: `${due.length === 1 ? "a declared wallet's balance" : `${due.length} declared wallets' balances`} changed on mainnet`,
      reason: "a declared wallet's token account changed by more than 0.01% of supply or $1,000 and held that balance for two polls (found by the 2-minute poll)",
      // the wallet, the token account that changed and its new raw amount, per claim
      outputs: due.map((t) => `${t.slug} ${t.claimId} ${t.role}: wallet ${short(t.owner)}, token account ${short(t.account)} now ${t.last}`).join("; "),
      calls: mine,
      runId: jobRunId("watcher"),
    });
    this.onChange(due);
  }

  status() {
    return { accounts: this.targets.length, claims: new Set(this.targets.map((t) => t.claimId)).size, pollS: POLL_MS / 1000, lastPollAt: this.lastPollAt, lastChangeAt: this.lastChangeAt, changes: this.changes, dustIgnored: this.dustIgnored, errors: this.errors, loadFailed: this.loadFailed };
  }
}
