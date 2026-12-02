// watcher: follows the demonstration lock's token account on Solana devnet. Two sources, so a
// dropped websocket never hides a move: an accountSubscribe (web3 onAccountChange, confirmed)
// and a getAccountInfo poll every 20 s that backs off to 5 min while the RPC errors.
import { PublicKey, type Connection } from "@solana/web3.js";
import { log } from "./context";
import { devnetConnection } from "./demo";

type Source = "subscription" | "poll";

/** Token amount (raw u64 at offset 64) of an SPL / Token-2022 token account. */
export function tokenAmount(data: Buffer | Uint8Array | null | undefined): bigint | null {
  if (!data || data.length < 72) return null;
  return Buffer.from(data).readBigUInt64LE(64);
}

export class AccountWatcher {
  private conn: Connection;
  private key: PublicKey;
  private last: bigint | null = null;
  private subId: number | null = null;
  private waiters: ((s: Source) => void)[] = [];
  private pollMs = 20_000;
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;
  lastEventAt: string | null = null;
  lastSource: Source | null = null;
  lastPollAt: string | null = null;
  pollErrors = 0;

  constructor(
    address: string,
    private onChange: (s: Source, amount: bigint | null) => void,
  ) {
    this.conn = devnetConnection();
    this.key = new PublicKey(address);
  }

  async start() {
    const info = await this.conn.getAccountInfo(this.key, "confirmed");
    this.last = tokenAmount(info?.data);
    this.subId = this.conn.onAccountChange(this.key, (acc) => this.seen("subscription", tokenAmount(acc.data)), { commitment: "confirmed" });
    this.schedule();
    await log({ actor: "watcher", action: "watching the demonstration lock", reason: "watcher: accountSubscribe on the team token account, getAccountInfo poll every 20 s as a fallback", subject: this.key.toBase58(), outputs: `balance ${this.last?.toString() ?? "?"} (raw units)` });
  }

  private schedule() {
    if (this.stopped) return;
    this.timer = setTimeout(() => this.poll(), this.pollMs);
  }

  private async poll() {
    try {
      const info = await this.conn.getAccountInfo(this.key, "confirmed");
      this.lastPollAt = new Date().toISOString();
      this.pollErrors = 0;
      this.pollMs = 20_000;
      this.seen("poll", tokenAmount(info?.data));
    } catch {
      this.pollErrors++;
      this.pollMs = Math.min(300_000, this.pollMs * 2);
    }
    this.schedule();
  }

  private seen(src: Source, amount: bigint | null) {
    if (amount === null || amount === this.last) return;
    this.last = amount;
    this.lastEventAt = new Date().toISOString();
    this.lastSource = src;
    const w = this.waiters;
    this.waiters = [];
    if (w.length) for (const f of w) f(src);
    else this.onChange(src, amount);
  }

  /** Resolves on the next balance change (or null after the timeout). */
  waitForChange(timeoutMs: number): Promise<Source | null> {
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        this.waiters = this.waiters.filter((f) => f !== done);
        resolve(null);
      }, timeoutMs);
      const done = (s: Source) => {
        clearTimeout(t);
        resolve(s);
      };
      this.waiters.push(done);
    });
  }

  async stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.subId !== null) await this.conn.removeAccountChangeListener(this.subId).catch(() => {});
  }

  status() {
    return { address: this.key.toBase58(), mode: this.subId !== null ? "subscription + 20 s poll" : "poll", pollMs: this.pollMs, pollErrors: this.pollErrors, lastPollAt: this.lastPollAt, lastEventAt: this.lastEventAt, lastSource: this.lastSource };
  }
}
