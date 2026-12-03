import { describe, expect, it } from "vitest";
import { checkDeadline, DeadlineError, withDeadline, fetchSignal } from "../lib/core/deadline";
import { hourlyAlarm, lastSlot } from "../worker/daemon-alarm";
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
  it("fast filings first (oldest first), filings that hit their limit last", async () => {
    const { examineOrder } = await import("../worker/hourly");
    const seen = {
      a: { ok: false, at: "2026-12-03T10:00:00Z" },
      b: { ok: true, at: "2026-12-03T09:00:00Z" },
      c: { ok: true, at: "2026-12-03T08:00:00Z" },
      d: { ok: false, at: "2026-12-03T09:30:00Z" },
    };
    expect(examineOrder(["a", "b", "c", "d", "e"], seen)).toEqual(["e", "c", "b", "d", "a"]);
  });
});
