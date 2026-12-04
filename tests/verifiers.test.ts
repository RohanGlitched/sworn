// Verifier rules on fixtures: a stub Fetchers answers each call from fixed data, so the
// verdict rules are tested without any network.
import { describe, expect, it } from "vitest";
import { routeClaim, type VerifyCtx } from "../lib/core/verifiers";
import type { Claim, Exhibit, FilingMeta } from "../lib/core/types";

const SYSTEM = "11111111111111111111111111111111";
const ex = (label: string): Exhibit => ({ source: "solana-rpc", label, at: "2026-12-02T00:00:00Z" });
const MINT = "DT9SjdPphTLEhjt9YawPbj45xWgjD9uiT6NzZfLG8Eoy";
const TEAM = "B4PgnRvwNd1eY6JVf2em2nC7C52QMASQdRE6mRBEGmGC";
const EXCH = "6XkfZzjMpYP8Mz9Jqz1KLoF6dUQANT9ey5qwF9ojbBxU";
const TREAS = "5ffsJFtv81oiLauBPeexVjnNToMGfFHDrQ3TskJXt2ef";
const TREAS2 = "CAhtU7g2gwx5ctUzuheoEBQRwNg9tgezHqSer7rW7JgA";

interface Fix {
  balances: Record<string, number>;
  moves?: Record<string, { at: string; tx: string; change: number; counterparty: string | null }[]>;
  supply?: number;
  noCg?: boolean;
}

function stub(f: Fix): any {
  return {
    opts: { noCg: f.noCg ?? true },
    account: async (a: string) => ({ owner: SYSTEM, exists: true, exhibit: ex("account " + a), r: { ok: true, slot: 1 } }),
    tokenAccount: async () => ({ info: null, exhibit: ex("ta") }),
    tokenBalance: async (owner: string) => ({ bal: { total: f.balances[owner] ?? 0, slot: 1, accounts: [{ pubkey: owner + "-ata" }] }, exhibit: ex("balance " + owner) }),
    cgBalances: async () => ({ ok: false, exhibit: ex("cg") }),
    mint: async () => ({ info: { supply: f.supply ?? 1_000_000_000, decimals: 6, mintAuthority: null, freezeAuthority: null, slot: 1 }, exhibit: ex("mint") }),
    history: async (holder: string) => ({ moves: (f.moves?.[holder] ?? []).map((m) => ({ ...m, slot: 1 })), exhibits: [{ ...ex("history"), method: "getSignaturesForAddress", status: 200 }], capped: false, total: f.moves?.[holder]?.length ?? 0 }),
    cgTransfersAll: async () => ({ ok: true, rows: [], exhibits: [], pages: 1, windows: 1, capped: false }),
  };
}

const meta = (extra: Partial<FilingMeta> = {}): FilingMeta => ({
  slug: "t",
  filingId: "f",
  issuer: "Test",
  ticker: "TST",
  framework: "B2",
  ttfVersion: "2.0",
  filedDate: "2026-06-01",
  status: "current",
  gaps: "",
  sourceUrl: "",
  fetched: "",
  coingeckoId: "",
  mint: MINT,
  cluster: "devnet",
  ...extra,
});

const claim = (id: string, type: Claim["type"], values: Claim["values"], quote = "q", section = "8"): Claim =>
  ({ id, type, values, quote, section, commitment: "state", source: "hand", guard: { status: "kept", checks: [] } }) as unknown as Claim;

const ctxFor = (claims: Claim[], f: Fix, m = meta()): VerifyCtx => ({ meta: m, claims, fx: stub(f), priceUsd: null, now: new Date("2026-12-02T12:00:00Z") });

describe("W-202 locked wallet (devnet, net rule)", () => {
  const lock = claim("c1", "wallet_lock", { address: TEAM, amount: 250_000_000, until: "2027-06-30", role: "Team vesting wallet" });
  it("holds when nothing moved", async () => {
    const r = await routeClaim(lock).run(lock, ctxFor([lock], { balances: { [TEAM]: 250_000_000 } }));
    expect(r.verdict).toBe("holds");
  });
  it("is breached while the wallet holds less than the locked amount", async () => {
    const r = await routeClaim(lock).run(
      lock,
      ctxFor([lock], { balances: { [TEAM]: 245_000_000 }, moves: { [TEAM]: [{ at: "2026-12-02T11:00:00Z", tx: "s1", change: -5_000_000, counterparty: EXCH }] } }),
    );
    expect(r.verdict).toBe("breached");
    expect(r.headline).toContain("5,000,000");
  });
  it("is cured (Holds) once the tokens are back, and keeps both transactions", async () => {
    const r = await routeClaim(lock).run(
      lock,
      ctxFor([lock], {
        balances: { [TEAM]: 250_000_000 },
        moves: {
          [TEAM]: [
            { at: "2026-12-02T11:00:00Z", tx: "s1", change: -5_000_000, counterparty: EXCH },
            { at: "2026-12-02T11:02:00Z", tx: "s2", change: 5_000_000, counterparty: EXCH },
          ],
        },
      }),
    );
    expect(r.verdict).toBe("holds");
    expect(r.headline).toMatch(/^Cured/);
    expect(r.timeline?.map((t) => t.tx)).toEqual(["s1", "s2"]);
  });
});

describe("W-201 declared wallet", () => {
  const w1 = claim("c1", "declared_wallet", { address: TREAS, role: "Foundation Treasury 1" }, "q1", "11");
  const w2 = claim("c2", "declared_wallet", { address: TREAS2, role: "Foundation Treasury 3" }, "q2", "11");
  it("holds when the balance counts", async () => {
    const r = await routeClaim(w1).run(w1, ctxFor([w1, w2], { balances: { [TREAS]: 5_000_000 } }));
    expect(r.verdict).toBe("holds");
  });
  it("a move to another declared wallet is internal: Holds, noted", async () => {
    const r = await routeClaim(w1).run(
      w1,
      ctxFor([w1, w2], {
        balances: { [TREAS]: 0, [TREAS2]: 40_000_000 },
        moves: {
          [TREAS]: [
            { at: "2026-01-01T00:00:00Z", tx: "in", change: 40_000_000, counterparty: null },
            { at: "2026-08-01T00:00:00Z", tx: "out", change: -40_000_000, counterparty: TREAS2 },
          ],
        },
      }),
    );
    expect(r.verdict).toBe("holds");
    expect(r.headline).toContain("Moved to declared");
  });
  it("emptied to an undeclared wallet after the filing date is Changed since filing", async () => {
    const r = await routeClaim(w1).run(
      w1,
      ctxFor([w1, w2], {
        balances: { [TREAS]: 0 },
        moves: {
          [TREAS]: [
            { at: "2026-01-01T00:00:00Z", tx: "in", change: 40_000_000, counterparty: null },
            { at: "2026-08-01T00:00:00Z", tx: "out", change: -40_000_000, counterparty: EXCH },
          ],
        },
      }),
    );
    expect(r.verdict).toBe("changed");
    expect(r.timeline?.some((t) => t.tx === "out")).toBe(true);
  });
  it("emptied before the filing date is Differs", async () => {
    const r = await routeClaim(w1).run(
      w1,
      ctxFor([w1, w2], {
        balances: { [TREAS]: 0 },
        moves: {
          [TREAS]: [
            { at: "2025-01-01T00:00:00Z", tx: "in", change: 40_000_000, counterparty: null },
            { at: "2025-07-17T00:00:00Z", tx: "out", change: -40_000_000, counterparty: EXCH },
          ],
        },
      }),
    );
    expect(r.verdict).toBe("differs");
  });
  it("dust does not count as holding the role", async () => {
    const r = await routeClaim(w1).run(w1, ctxFor([w1, w2], { balances: { [TREAS]: 10 }, moves: { [TREAS]: [{ at: "2026-08-01T00:00:00Z", tx: "dust", change: 10, counterparty: null }] } }));
    expect(r.verdict).not.toBe("holds");
  });
  it("an empty address with no history and no stated amount is Can't check", async () => {
    const r = await routeClaim(w1).run(w1, ctxFor([w1, w2], { balances: { [TREAS]: 0 }, moves: { [TREAS]: [] } }));
    expect(r.verdict).toBe("cant_check");
  });
});

describe("A-303 terms stated twice", () => {
  const c = claim("c1", "term_conflict", { date: "2027-03-03", otherDate: "2026-03-03", role: "seed vesting end date", against: { section: "15", quote: "all tokens were vested 3 years after TGE on March 3, 2026." } }, "Vesting concluded on March 3, 2027.", "7");
  it("two different end dates don't add up", async () => {
    const r = await routeClaim(c).run(c, ctxFor([c], { balances: {} }, meta({ cluster: "mainnet-beta" })));
    expect(r.verdict).toBe("doesnt_add_up");
  });
  it("the same date twice holds", async () => {
    const same = claim("c2", "term_conflict", { ...c.values, otherDate: "2027-03-03" }, c.quote, "7");
    const r = await routeClaim(same).run(same, ctxFor([same], { balances: {} }));
    expect(r.verdict).toBe("holds");
  });
});

describe("routing", () => {
  it("sends each claim type to its rule", () => {
    expect(routeClaim(claim("a", "wallet_lock", { address: TEAM })).code).toBe("W-202");
    expect(routeClaim(claim("b", "term_conflict", {})).code).toBe("A-303");
    expect(routeClaim(claim("c", "declared_wallet", { address: TEAM, role: "Treasury" })).code).toBe("W-201");
    expect(routeClaim(claim("d", "declared_wallet", { address: TEAM, role: "Program upgrade authority" })).code).toBe("W-205");
  });
});

describe("honest Holds (R4)", () => {
  const t1 = claim("c1", "declared_wallet", { address: TREAS, role: "Foundation Treasury 1" }, "q1", "11");
  it("a treasury wallet that lost 44% to an undeclared wallet is Changed, not Holds", async () => {
    const r = await routeClaim(t1).run(
      t1,
      ctxFor([t1], {
        balances: { [TREAS]: 56_000_000 },
        moves: {
          [TREAS]: [
            { at: "2026-01-01T00:00:00Z", tx: "in", change: 100_000_000, counterparty: null },
            { at: "2026-08-01T00:00:00Z", tx: "out", change: -44_000_000, counterparty: EXCH },
          ],
        },
      }),
    );
    expect(r.verdict).toBe("changed");
    expect(r.explanationRequested).toBe(false);
  });
  it("a 10% outflow still Holds", async () => {
    const r = await routeClaim(t1).run(
      t1,
      ctxFor([t1], {
        balances: { [TREAS]: 90_000_000 },
        moves: {
          [TREAS]: [
            { at: "2026-01-01T00:00:00Z", tx: "in", change: 100_000_000, counterparty: null },
            { at: "2026-08-01T00:00:00Z", tx: "out", change: -10_000_000, counterparty: EXCH },
          ],
        },
      }),
    );
    expect(r.verdict).toBe("holds");
  });
  it("a buyback wallet that only receives tokens is Can't check", async () => {
    const bb = claim("c9", "buyback", { address: TREAS, percent: 20 }, "20% of fees go to buybacks", "9");
    const f = stub({ balances: { [TREAS]: 5_000_000 } });
    f.cgWalletTrades = async () => ({ ok: true, rows: [], exhibits: [], capped: false });
    f.cgTransfersAll = async () => ({ ok: true, rows: [{ direction: "in", amount: "1000", block_timestamp: "2026-11-30T00:00:00Z" }], exhibits: [], pages: 1, windows: 1, capped: false });
    f.cgSimplePrice = async () => ({ data: null, exhibit: ex("p") });
    const r = await routeClaim(bb).run(bb, { ...ctxFor([bb], { balances: {} }), fx: f });
    expect(r.verdict).toBe("cant_check");
    expect(r.headline).toMatch(/no purchases seen/);
  });
});

describe("S-101 a stated ceiling above the chain (no recorded burn)", () => {
  const S101 = (cl: Claim, authority: string | null = null, supply = 1_000_000_000) => {
    const x = ctxFor([cl], { balances: {}, supply }, meta({ cluster: "mainnet-beta" }));
    (x.fx as any).mint = async () => ({ info: { supply, decimals: 6, mintAuthority: authority, freezeAuthority: null, slot: 1 }, exhibit: { source: "rpc", label: "mint", at: "2026-12-02T00:00:00Z" } });
    (x.fx as any).cgCoin = async () => ({ ok: false, exhibit: { source: "coingecko", label: "coin", at: "2026-12-02T00:00:00Z" } });
    (x.fx as any).allSignatures = async () => ({ sigs: [], complete: true, exhibit: null });
    return x;
  };
  const launched = (n: number) => claim("s1", "total_supply", { amount: n }, `The token launched with ${n.toLocaleString("en-US")} tokens.`, "7");
  const cap = (n: number) => claim("s4", "total_supply", { amount: n }, `There is a hard cap of ${n.toLocaleString("en-US")} tokens.`, "7");
  const circ = (n: number) => claim("s3", "total_supply", { amount: n }, `The maximum circulating supply is ${n.toLocaleString("en-US")} tokens.`, "7");
  const AUTH = "AUTH11111111111111111111111111111111111111";
  it("a hard cap is a ceiling: supply under it holds, with or without a mint authority, and never says Changed", async () => {
    const c = cap(6_000_000_000);
    for (const auth of [null, AUTH]) {
      const r = await routeClaim(c).run(c, S101(c, auth, 5_000_000_000));
      expect(r.verdict).toBe("holds");
    }
  });
  it("a launch figure above today's supply is history: Can't check, never Changed, never 'burned'", async () => {
    const c = launched(1_250_000_000);
    const r = await routeClaim(c).run(c, S101(c));
    expect(r.verdict).toBe("cant_check");
    expect(r.headline).not.toMatch(/burned/);
  });
  it("a figure called circulating supply, above the chain with no burn to explain it: Changed, no explanation asked", async () => {
    const c = circ(1_250_000_000);
    for (const auth of [null, AUTH]) {
      const r = await routeClaim(c).run(c, S101(c, auth));
      expect(r.verdict).toBe("changed");
      expect(r.explanationRequested).toBe(false);
      expect(r.exhibits.length).toBeGreaterThan(0);
    }
  });
  it("within 0.05% of the chain it holds", async () => {
    const c = circ(1_000_400_000);
    const r = await routeClaim(c).run(c, S101(c));
    expect(r.verdict).toBe("holds");
  });
  it("an exact figure still holds", async () => {
    const e = claim("s2", "total_supply", { amount: 1_000_000_000 }, "The total supply is 1,000,000,000 tokens.", "7");
    const r = await routeClaim(e).run(e, S101(e));
    expect(r.verdict).toBe("holds");
  });
});
