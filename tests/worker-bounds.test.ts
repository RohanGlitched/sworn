import { describe, expect, it } from "vitest";
import { checkDeadline, DeadlineError, withDeadline, fetchSignal } from "../lib/core/deadline";
import { hourlyAlarm, hourlyMissedAlarm, lastSlot } from "../worker/daemon-alarm";
import { runCapFor } from "../worker/hourly";
import { freshAllowed } from "../lib/core/fetchers";

describe("job deadlines", () => {
  it("stops a job that waits forever", async () => {
    const t0 = Date.now();
    await expect(withDeadline(80, "stuck", () => new Promise(() => {}))).rejects.toBeInstanceOf(DeadlineError);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
  it("makes calls inside the job refuse to start after the deadline", async () => {
    const ctl = new AbortController();
    await expect(
      withDeadline(5000, "job", async () => {
        ctl.abort();
        checkDeadline();
      }, ctl),
    ).rejects.toBeInstanceOf(DeadlineError);
  });
  it("a job's fetch signal fires with the job", async () => {
    const ctl = new AbortController();
    let aborted = false;
    await withDeadline(5000, "job", async () => {
      const s = fetchSignal(60_000);
      ctl.abort();
      aborted = s.aborted;
    }, ctl).catch(() => {});
    expect(aborted).toBe(true);
  });
});

describe("hourly watchdog", () => {
  const at = (h: number, m: number) => Date.UTC(2026, 11, 3, h, m, 0);
  it("finds the last :05 slot", () => {
    expect(lastSlot(at(8, 49))).toBe(at(8, 5));
    expect(lastSlot(at(8, 3))).toBe(at(7, 5));
  });
  it("is late 10 minutes after a slot that never started", () => {
    expect(hourlyAlarm(at(8, 12), new Date(at(7, 5)).toISOString(), null, 360_000)).toBeNull();
    expect(hourlyAlarm(at(8, 16), new Date(at(7, 5)).toISOString(), null, 360_000)?.kind).toBe("hourly_late");
    expect(hourlyAlarm(at(8, 16), new Date(at(8, 5, )).toISOString(), null, 360_000)).toBeNull();
  });
  it("flags a run that overruns", () => {
    expect(hourlyAlarm(at(9, 40), null, { startedAt: new Date(at(9, 5)).toISOString() }, 360_000)?.kind).toBe("hourly_overrunning");
  });
});

describe("spend", () => {
  it("caps a run by what is left of the month", () => {
    expect(runCapFor(0, 60000, new Date(Date.UTC(2026, 11, 3)))).toBeGreaterThan(200);
    expect(runCapFor(0, 60000, new Date(Date.UTC(2026, 11, 3)))).toBeLessThanOrEqual(300);
    expect(runCapFor(59900, 60000, new Date(Date.UTC(2026, 11, 3)))).toBe(15);
  });
  it("never forces transfer walks past the cache", () => {
    expect(freshAllowed("/onchain/networks/solana/wallets/abc/transfers?token=x&from=2026-01-01")).toBe(false);
    expect(freshAllowed("/onchain/wallets/abc/balances?networks=solana")).toBe(true);
  });
});

describe("evidence root", () => {
  it("commits to Coingecko responses and transactions, not to slot-bound account reads", async () => {
    const { evidenceRootOf } = await import("../lib/core/hash");
    const a = [{ source: "coingecko", sha256: "aa" }, { source: "solana-rpc", method: "getTransaction", sha256: "bb" }, { source: "solana-rpc", method: "getAccountInfo", sha256: "cc" }];
    const b = [{ source: "solana-rpc", method: "getAccountInfo", sha256: "zz" }, { source: "solana-rpc", method: "getTransaction", sha256: "bb" }, { source: "coingecko", sha256: "aa" }];
    expect(evidenceRootOf(a)).toBe(evidenceRootOf(b));
    expect(evidenceRootOf([{ source: "coingecko", sha256: "ab" }, a[1]])).not.toBe(evidenceRootOf(a));
    expect(evidenceRootOf([{ source: "solana-rpc", method: "getAccountInfo", sha256: "cc" }])).toBeUndefined();
  });
  it("the ruling hash changes when its evidence changes", async () => {
    const { hashRulingObject } = await import("../lib/core/hash");
    const base: any = { claimId: "x-c1", filingId: "f", rule: "W-201", ruleVersion: 5, verdict: "holds", headline: "h", said: "s", shows: "t", exhibits: [] };
    expect(hashRulingObject({ ...base, evidenceRoot: "1" })).not.toBe(hashRulingObject({ ...base, evidenceRoot: "2" }));
    expect(hashRulingObject(base)).toBe(hashRulingObject({ ...base, evidenceRoot: undefined }));
  });
});

describe("hourly order and budget", () => {
  const st = (slug: string, ruledAt: string | null, o: any = {}) => ({ slug, ruledAt, behind: false, claimsChanged: false, ...o });
  it("filings behind the rules first, oldest ruling first; a failure no longer sends a filing last", async () => {
    const { examineOrder } = await import("../worker/hourly-plan");
    const order = examineOrder([
      st("current-new", "2026-12-03T21:00:00Z"),
      st("failed-behind", "2026-12-03T08:00:00Z", { behind: true, seen: { ok: false, at: "2026-12-03T21:00:00Z" } }),
      st("behind-newer", "2026-12-03T12:00:00Z", { behind: true }),
      st("current-old", "2026-12-03T18:00:00Z"),
      st("never", null),
    ]);
    expect(order).toEqual(["never", "failed-behind", "behind-newer", "current-old", "current-new"]);
  });
  it("skips filings that are current and fresh, and sends slow or unfinished ones to the heavy lane", async () => {
    const { planHourly } = await import("../worker/hourly-plan");
    const now = Date.parse("2026-12-03T22:00:00Z");
    const plan = planHourly(
      [
        st("fresh", "2026-12-03T21:30:00Z"),
        st("old-current", "2026-12-03T10:00:00Z"),
        st("slow", "2026-12-03T09:00:00Z", { behind: true, seen: { ok: true, at: "x", ms: 400_000 } }),
        st("unfinished", "2026-12-03T08:00:00Z", { behind: true, seen: { ok: false, at: "x" } }),
        st("changed", "2026-12-03T21:30:00Z", { claimsChanged: true }),
      ],
      now,
    );
    expect(plan.skipped).toEqual(["fresh"]);
    expect(plan.heavy).toEqual(["unfinished", "slow"]);
    expect(plan.light).toEqual(["changed", "old-current"]);
  });
  it("raises filing_stale only after the hours, and only for filings behind", async () => {
    const { staleAlarms } = await import("../worker/hourly-plan");
    const now = Date.parse("2026-12-03T22:00:00Z");
    const rows = staleAlarms([st("a", "2026-12-03T09:00:00Z", { behind: true }), st("b", "2026-12-03T21:00:00Z", { behind: true }), st("c", "2026-12-03T01:00:00Z")], now);
    expect(rows.map((r) => r.slug)).toEqual(["a"]);
  });
  it("finds rulings made under older versions", async () => {
    const { staleRulings } = await import("../worker/hourly-plan");
    const cur = new Map([["W-201", 5]]);
    expect(staleRulings([{ rule: "W-201", ruleVersion: 3 }, { rule: "W-201", ruleVersion: 5 }, { rule: "X", ruleVersion: 1 }] as any, cur).length).toBe(1);
  });
  it("words: counts and durations", async () => {
    const { nFilings, duration } = await import("../worker/hourly-plan");
    expect(nFilings(1)).toBe("1 filing");
    expect(nFilings(3)).toBe("3 filings");
    expect(duration(2_077_690)).toBe("35 min");
    expect(duration(41_000)).toBe("41 s");
  });
});

describe("pagedSignatures", () => {
  it("reads a long history once, then only the newest page", async () => {
    const rpcMod = await import("../lib/core/rpc");
    const mk = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => ({ signature: "s" + (b - 1 - i), blockTime: 1, slot: b - 1 - i, err: null }));
    let chain = mk(0, 2003); // newest first: s2002 .. s0
    let calls = 0;
    const real = globalThis.fetch;
    globalThis.fetch = (async (_u: any, init: any) => {
      calls++;
      const body = JSON.parse(init.body);
      const cfg = body.params[1];
      const start = cfg.before ? chain.findIndex((x) => x.signature === cfg.before) + 1 : 0;
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: chain.slice(start, start + cfg.limit) }), { status: 200 });
    }) as any;
    const store: Record<string, any> = {};
    rpcMod.setPersistentSigCache({ get: (k) => store[k], set: (k, v) => (store[k] = v) });
    try {
      const a = await rpcMod.pagedSignatures("WalletX", 25, "https://rpc.test");
      expect(a.sigs.length).toBe(2003);
      expect(a.complete).toBe(true);
      expect(a.pages).toBe(3);
      chain = [...mk(2003, 2005), ...chain]; // two new transactions
      rpcMod.clearRpcCache();
      calls = 0;
      const b = await rpcMod.pagedSignatures("WalletX", 25, "https://rpc.test");
      expect(calls).toBe(1);
      expect(b.sigs.length).toBe(2005);
      expect(b.sigs[0].signature).toBe("s2004");
      expect(b.sigs[2004].signature).toBe("s0");
      expect(b.complete).toBe(true);
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe("hourly missed alarm", () => {
  const now = Date.parse("2026-12-04T10:00:00Z");
  it("fires only after 75 minutes with no run begun and none running", () => {
    expect(hourlyMissedAlarm(now, "2026-12-04T09:10:00Z", null)?.kind).toBeUndefined();
    expect(hourlyMissedAlarm(now, "2026-12-04T08:30:00Z", null)?.kind).toBe("hourly_missed");
    expect(hourlyMissedAlarm(now, "2026-12-04T08:30:00Z", { startedAt: "x" })).toBeNull();
    // a freshly started daemon with no record gets 75 minutes of grace
    expect(hourlyMissedAlarm(now, null, null, now - 10 * 60_000)).toBeNull();
  });
});
