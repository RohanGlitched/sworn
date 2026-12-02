/** A request gate: at most `maxInFlight` at once and at least `spacingMs` between starts. */
export class Gate {
  private inFlight = 0;
  private lastStart = 0;
  private queue: (() => void)[] = [];
  constructor(
    private maxInFlight: number,
    private spacingMs: number,
  ) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await fn();
    } finally {
      this.inFlight--;
      const next = this.queue.shift();
      if (next) next();
    }
  }

  private async acquire(): Promise<void> {
    if (this.inFlight >= this.maxInFlight) await new Promise<void>((r) => this.queue.push(r));
    this.inFlight++;
    const wait = this.lastStart + this.spacingMs - Date.now();
    if (wait > 0) await sleep(wait);
    this.lastStart = Date.now();
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class TtlCache<V> {
  private map = new Map<string, { v: V; exp: number }>();
  constructor(private max = 500) {}
  get(k: string): V | undefined {
    const e = this.map.get(k);
    if (!e) return undefined;
    if (e.exp < Date.now()) {
      this.map.delete(k);
      return undefined;
    }
    this.map.delete(k);
    this.map.set(k, e);
    return e.v;
  }
  /** Returns the entry even if expired (for stale-on-error). */
  stale(k: string): V | undefined {
    return this.map.get(k)?.v;
  }
  clear() {
    this.map.clear();
  }
  set(k: string, v: V, ttlMs: number) {
    this.map.set(k, { v, exp: Date.now() + ttlMs });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }
}
