// Round 6 fixes: no invented baselines (W-201 v6), the 20% rule applies to every role, a failed Coingecko
// read is not an empty one (S-102, S-104), and a keyless re-run keeps the stored ruling.
import { describe, expect, it } from "vitest";
import { failedRead, routeClaim, type VerifyCtx } from "../lib/core/verifiers";
import type { Claim, Exhibit, FilingMeta } from "../lib/core/types";

const SYSTEM = "11111111111111111111111111111111";
const ex = (label: string): Exhibit => ({ source: "solana-rpc", label, at: "2026-12-02T00:00:00Z" });
const MINT = "DT9SjdPphTLEhjt9YawPbj45xWgjD9uiT6NzZfLG8Eoy";
const HOLDER = "5ffsJFtv81oiLauBPeexVjnNToMGfFHDrQ3TskJXt2ef";
const OTHER = "6XkfZzjMpYP8Mz9Jqz1KLoF6dUQANT9ey5qwF9ojbBxU";

interface Fix {
  balance: number;
  moves?: { at: string; tx: string; change: number; counterparty: string | null }[];
  sigRead?: boolean; // the signature list read counts as a successful read
  cgOut?: number[];
  cgIn?: number[];
  noCg?: boolean;
}
const cgRows = (dir: "in" | "out", amounts: number[]) => amounts.map((a, i) => ({ direction: dir, amount: String(a), to_address: dir === "out" ? OTHER : HOLDER, from_address: dir === "in" ? OTHER : HOLDER, block_timestamp: `2026-09-0${i + 1}T00:00:00Z` }));
function stub(f: Fix): any {
  return {
    opts: { noCg: f.noCg ?? false },
    account: async (a: string) => ({ owner: SYSTEM, exists: true, exhibit: ex("account " + a), r: { ok: true, slot: 1 } }),
    tokenAccount: async () => ({ info: null, exhibit: ex("ta") }),
    tokenBalance: async (owner: string) => ({ bal: { total: f.balance, slot: 1, accounts: [{ pubkey: owner + "-ata" }] }, exhibit: ex("balance") }),
    cgBalances: async () => ({ ok: false, exhibit: ex("cg") }),
    mint: async () => ({ info: { supply: 1_000_000_000, decimals: 6, mintAuthority: null, freezeAuthority: null, slot: 1 }, exhibit: ex("mint") }),
    history: async () => ({ moves: (f.moves ?? []).map((m) => ({ ...m, slot: 1 })), exhibits: [f.sigRead === false ? ex("history") : { ...ex("history"), method: "getSignaturesForAddress", status: 200 }], capped: false, total: f.moves?.length ?? 0 }),
    cgTransfersAll: async (_a: string, q: { direction?: string }) => ({ ok: true, rows: cgRows(q.direction === "in" ? "in" : "out", (q.direction === "in" ? f.cgIn : f.cgOut) ?? []), exhibits: [ex("cg transfers")], pages: 1, windows: 1, capped: false }),
  };
}
const meta = (): FilingMeta => ({ slug: "t", filingId: "f", issuer: "Test", ticker: "TST", framework: "B2", ttfVersion: "2.0", filedDate: "2026-06-01", status: "current", gaps: "", sourceUrl: "", fetched: "", coingeckoId: "", mint: MINT, cluster: "devnet" });
const wallet = (role: string): Claim => ({ id: "c1", type: "declared_wallet", values: { address: HOLDER, role }, quote: "q", section: "11", commitment: "state", source: "hand", guard: { status: "kept", checks: [] } }) as unknown as Claim;
const run = (role: string, f: Fix) => {
  const c = wallet(role);
  const ctx: VerifyCtx = { meta: meta(), claims: [c], fx: stub(f), priceUsd: null, now: new Date("2026-12-02T12:00:00Z") };
  return routeClaim(c).run(c, ctx);
};

describe("W-201 v6: no invented filing-date balance", () => {
  it("is at version 6", () => expect(routeClaim(wallet("Treasury")).version).toBe(6));
  it("rebuilds the baseline from Coingecko when the chain history read zero changes but Coingecko lists outflows (Changed, not '+0.0% since')", async () => {
    const r = await run("Foundation operational treasury", { balance: 8_000_000, moves: [], cgOut: [2_000_000, 2_000_000] });
    expect(r.verdict).toBe("changed");
    expect(r.shows).toContain("rebuilt from Coingecko");
    expect(r.shows).not.toContain("+0.0%");
  });
  it("is Can't check, never Holds, when the history is not shown complete and nothing else gives a baseline", async () => {
    const r = await run("Foundation operational treasury", { balance: 8_000_000, moves: [], sigRead: false, noCg: true });
    expect(r.verdict).toBe("cant_check");
    expect(r.headline).toMatch(/No filing-date balance/);
  });
  it("still holds when the read is complete and nothing moved", async () => {
    const r = await run("Foundation operational treasury", { balance: 8_000_000, moves: [] });
    expect(r.verdict).toBe("holds");
  });
});

describe("W-201 v6: the published 20% rule applies to every role", () => {
  it("rules Changed for a non-insider wallet that sent more than 20% to undeclared wallets", async () => {
    const r = await run("Ecosystem rewards pool", { balance: 70_000_000, moves: [{ at: "2026-05-01T00:00:00Z", tx: "s0", change: 100_000_000, counterparty: OTHER }, { at: "2026-09-01T00:00:00Z", tx: "s1", change: -30_000_000, counterparty: OTHER }], cgOut: [30_000_000] });
    expect(r.verdict).toBe("changed");
    expect(r.note).toMatch(/fifth/);
  });
});

describe("S-102 and S-104: a failed Coingecko read is not an empty one", () => {
  const claim = (type: string, values: any): Claim => ({ id: "c2", type, values, quote: "q", section: "3", commitment: "state", source: "hand", guard: { status: "kept", checks: [] } }) as unknown as Claim;
  const failing = (): any => ({
    opts: { noCg: false },
    mint: async () => ({ info: { supply: 1_000_000_000, decimals: 6, mintAuthority: null, freezeAuthority: null, slot: 1 }, exhibit: ex("mint") }),
    cgHistory: async () => ({ ok: false, status: 0, data: null, error: "Coingecko key is not configured, so this check can't run here.", exhibit: ex("cg") }),
    cgMarketChartRange: async () => ({ ok: false, status: 0, data: null, error: "Coingecko key is not configured, so this check can't run here.", exhibit: ex("cg") }),
  });
  const ctx = (c: Claim): VerifyCtx => ({ meta: { ...meta(), coingeckoId: "tst" }, claims: [c], fx: failing(), priceUsd: null, now: new Date("2026-12-02T12:00:00Z") });
  it("S-104 says the read failed, not that Coingecko has no market cap", async () => {
    const c = claim("supply_at_launch", { amount: 100, date: "2026-01-01" });
    const r = await routeClaim(c).run(c, ctx(c));
    expect(r.verdict).toBe("cant_check");
    expect(r.headline).toMatch(/unavailable in this run/);
    expect(r.headline).not.toMatch(/No Coingecko market cap/);
    expect(failedRead(r)).toBe(true);
  });
  it("S-102 says the read failed, not that Coingecko has no history", async () => {
    const c = claim("circulating_supply", { amount: 100, asOf: "2026-01-01" });
    const r = await routeClaim(c).run(c, ctx(c));
    expect(r.verdict).toBe("cant_check");
    expect(r.headline).toMatch(/unavailable in this run/);
    expect(failedRead(r)).toBe(true);
  });
  it("a Can't check from what Coingecko said is not a failed read", () => {
    expect(failedRead({ verdict: "cant_check", headline: "No Coingecko history for that date" })).toBe(false);
    expect(failedRead({ verdict: "holds", headline: "Coingecko history unavailable in this run" })).toBe(false);
  });
});
