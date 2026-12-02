// mainwatch: follows the token accounts of the wallets the real filings declare (their W-201
// claims) on Solana mainnet, read-only. One getMultipleAccounts call every 2 minutes covers all
// of them; nothing is ever signed or sent. A balance change re-rules that one claim (staged),
// and the daemon then seals and publishes it together with the register.
import { getTokenBalance, rpc, short } from "../lib/core/rpc";
import type { Claim, FilingMeta } from "../lib/core/types";
import { log, store } from "./context";
import { tokenAmount } from "./watcher";

export interface WatchTarget {
  slug: string;
  claimId: string;
  role: string;
  owner: string;
  mint: string;
  account: string;
  last: string | null; // raw amount, as a string
}

const POLL_MS = 120_000;
const MIN_GAP_MS = 30 * 60_000; // one claim is re-ruled at most every 30 minutes

export class MainnetWatcher {
  targets: WatchTarget[] = [];
  lastPollAt: string | null = null;
  lastChangeAt: string | null = null;
  changes = 0;
  errors = 0;
  private timer: NodeJS.Timeout | null = null;
  private ruledAt = new Map<string, number>();

  constructor(private onChange: (changed: WatchTarget[]) => void) {}

  /** Find the token accounts of every declared holding wallet (one read per wallet). */
  async load() {
    const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
    const out: WatchTarget[] = [];
    for (const m of index) {
      if (m.demo || !m.mint) continue;
      const claims = await store.readJSON<{ kept: Claim[] }>("public", `claims/${m.filingId}.json`);
      for (const c of claims?.kept ?? []) {
        const a = c.values?.address as string | undefined;
        if (c.type !== "declared_wallet" || !a || a === m.mint) continue;
        const { bal } = await getTokenBalance(a, m.mint).catch(() => ({ bal: null }));
        for (const acc of bal?.accounts ?? []) out.push({ slug: m.slug, claimId: c.id, role: String(c.values?.role ?? "wallet"), owner: a, mint: m.mint, account: acc.pubkey, last: acc.raw.toString() });
      }
    }
    this.targets = out.slice(0, 200);
    await log({
      actor: "watcher",
      action: `watching ${this.targets.length} token accounts of declared wallets on mainnet`,
      reason: "watcher: the wallets real filings declare, read-only; getMultipleAccounts every 2 minutes; a change re-rules that claim",
      outputs: `${new Set(this.targets.map((t) => t.claimId)).size} claims in ${new Set(this.targets.map((t) => t.slug)).size} filings`,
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
    for (let i = 0; i < this.targets.length; i += 100) {
      const chunk = this.targets.slice(i, i + 100);
      const r = await rpc<any>("getMultipleAccounts", [chunk.map((t) => t.account), { encoding: "base64", commitment: "confirmed" }], `Watched token accounts (${chunk.length})`, { ttlMs: 1 });
      if (!r.ok || !r.result) {
        this.errors++;
        return;
      }
      (r.result.value ?? []).forEach((v: any, k: number) => {
        const t = chunk[k];
        const amt = v?.data?.[0] ? tokenAmount(Buffer.from(v.data[0], "base64")) : 0n;
        const now = (amt ?? 0n).toString();
        if (now !== t.last) {
          t.last = now;
          changed.push(t);
        }
      });
    }
    this.lastPollAt = new Date().toISOString();
    const due = changed.filter((t) => Date.now() - (this.ruledAt.get(t.claimId) ?? 0) > MIN_GAP_MS);
    if (!due.length) return;
    for (const t of due) this.ruledAt.set(t.claimId, Date.now());
    this.changes += due.length;
    this.lastChangeAt = this.lastPollAt;
    await log({ actor: "watcher", action: "a declared wallet's balance changed on mainnet", reason: "watcher: token account changed (getMultipleAccounts poll)", outputs: due.map((t) => `${t.slug} ${t.role} ${short(t.owner)}`).join("; ") });
    this.onChange(due);
  }

  status() {
    return { accounts: this.targets.length, claims: new Set(this.targets.map((t) => t.claimId)).size, pollS: POLL_MS / 1000, lastPollAt: this.lastPollAt, lastChangeAt: this.lastChangeAt, changes: this.changes, errors: this.errors };
  }
}
