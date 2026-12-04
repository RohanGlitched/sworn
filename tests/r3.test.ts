// Round-3 regressions: program accounts are named by their program, dated statements in the
// filing are read, role-crossing moves are asked about, Coingecko burns are burns, the claim date
// comes from the filing's own words, and the publication gate keeps findings off public pages.
// Transactions are real mainnet ones (fixtures/tx, saved read-only with scripts/fetch-fixtures.ts).
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { logInstructions, movementOf, movementsOf, streamflowOps, streamflowParties } from "../lib/core/txparse";
import { classify } from "../lib/core/counterparty";
import { crossesRoles, roleClass } from "../lib/core/roles";
import { datedCommitments, periodEnd } from "../lib/extract/commitments";
import { isCgBurn, refineAsOf } from "../lib/core/verifiers";
import { gateMap, gateSet, scrubText } from "../lib/core/publication";
import { consistencyPass } from "../lib/core/consistency";
import { SYN, syntheticCreate } from "./helpers/synthetic";
import type { Notice, Ruling, RulingSet } from "../lib/core/types";

const tx = (sig: string) => JSON.parse(readFileSync(path.join(__dirname, "..", "fixtures", "tx", `${sig}.json`), "utf8"));
const CLOUD = "CLoUDKc4Ane7HeQcPpE3YHnznRxhMimJ4MyaUqyHFzAu";
const NEW_DISTRIBUTOR = "3MPC72mLJEMNN5fk9THn8opv4UHmR6PaT6o8qe9AMN5Ran9x81D8Q1jD28etytApQLRB6SHNDSCrFfn3ZhHe7XM2";
const FUND_DISTRIBUTOR = "3Livt4fSTjx6wDqNdSj4kc8uEGQctkrPgX3NHkNpHUnsWMCX9NBzkepDpeNCcMs9xFidgTxMxS3xpkiMnuGtdmF1";
const FUND_MAGNA = "4EqhEAbkPmkzJ9nLcLnLsF5ioTaYsDg1mA6ihFr4BmBMnHQgTjroCTT1AWTnTTfDbbLkQRb4fPVbZ1mXpoSzVfEh";
const COMMUNITY_OPS = "DW5VgWAyTiPt8NN5S61NWiKEzVizVWuTtZjJeUovVcmb";
const DISTRIBUTOR = "A9Z2mcWvZ1qg4ZLUEpgD4BxeeWSx7WyQzkbXy1eRpUpC";
const TEAM_COLD_VAULT = "DEnpgmzoAGKXjRCGoLTALm91XMAw88q6npDHPRAmMQj1";
const MAGNA_ACCOUNT = "How2rJVQCFKP8iabjBXHoJqvFHCmHUHmFUj6HE9on8hs";

const ex = (label: string) => ({ source: "solana-rpc" as const, label, at: "2026-12-03T00:00:00Z", method: "x" });

describe("counterparties are named by their program (withheld-claim, withheld-claim)", () => {
  it("the 15M funding of a claim distributor is a move to a program account", () => {
    const m = movementOf(tx(FUND_DISTRIBUTOR), COMMUNITY_OPS, CLOUD, 9)!;
    expect(m.kind).toBe("out");
    expect(m.change).toBeCloseTo(-15_000_000, 3);
    expect(m.counterparty).toBe(DISTRIBUTOR);
    expect(logInstructions(tx(NEW_DISTRIBUTOR))).toEqual(["NewDistributor"]);
  });
  it("an unknown program is named by what its setup transaction did", async () => {
    const tokenAccount = "distributor-token-account";
    const fx: any = {
      account: async (a: string) => ({ owner: a === DISTRIBUTOR ? "9R2CZDyVjBBK2bxx6NfKdnYMYfh8TQEphUUgZ4861XqJ" : "11111111111111111111111111111111", exhibit: ex("account") }),
      allSignatures: async () => ({ sigs: [{ signature: NEW_DISTRIBUTOR, err: null }], complete: true, exhibit: ex("sigs") }),
      tx: async (s: string) => ({ tx: tx(s), exhibit: ex("tx") }),
    };
    const c = await classify(fx, DISTRIBUTOR, tokenAccount);
    expect(c.kind).toBe("program");
    expect(c.short).toBe("a claim distributor");
    expect(c.name).toMatch(/^a claim distributor \(program 9R2C/);
    expect(c.setup).toBe("NewDistributor");
    expect(c.name).not.toMatch(/wallet/);
  });
  it("Team Cold's 305M to Magna is a move to Magna vesting, not to a wallet", async () => {
    const m = movementOf(tx(FUND_MAGNA), TEAM_COLD_VAULT, CLOUD, 9)!;
    expect(m.change).toBeCloseTo(-305_051_334, 3);
    expect(m.counterparty).toBe(MAGNA_ACCOUNT);
    expect(m.absAfter).toBeCloseTo(11_315_666, 3);
    const fx: any = { account: async () => ({ owner: "magnaSHyv8zzKJJmr8NSz5JXmtdGDTTFPEADmvNAwbj", exhibit: ex("account") }) };
    const c = await classify(fx, MAGNA_ACCOUNT);
    expect(c).toMatchObject({ kind: "program", short: "Magna vesting" });
  });
  it("a plain wallet stays a wallet", async () => {
    const fx: any = { account: async () => ({ owner: "11111111111111111111111111111111", exhibit: ex("account") }) };
    expect((await classify(fx, COMMUNITY_OPS)).kind).toBe("wallet");
  });
});

describe("a transaction that burns and sends is two legs", () => {
  const H = "holder";
  const O = "other";
  const synthetic = {
    transaction: { message: { accountKeys: ["acctH", "acctO"], instructions: [{ parsed: { type: "burnChecked", info: { mint: "M", account: "acctH", tokenAmount: { uiAmountString: "10" } } } }] } },
    meta: {
      preTokenBalances: [
        { accountIndex: 0, mint: "M", owner: H, uiTokenAmount: { uiAmountString: "100" } },
        { accountIndex: 1, mint: "M", owner: O, uiTokenAmount: { uiAmountString: "0" } },
      ],
      postTokenBalances: [
        { accountIndex: 0, mint: "M", owner: H, uiTokenAmount: { uiAmountString: "40" } },
        { accountIndex: 1, mint: "M", owner: O, uiTokenAmount: { uiAmountString: "50" } },
      ],
      innerInstructions: [],
    },
  };
  it("burn leg first, then the transfer leg with its counterparty", () => {
    const legs = movementsOf(synthetic, H, "M", 0);
    expect(legs.map((l) => [l.kind, l.change, l.counterparty])).toEqual([
      ["burn", -10, null],
      ["out", -50, O],
    ]);
    expect(legs[1].counterpartyAccount).toBe("acctO");
  });
  it("movementOf sums the legs", () => {
    expect(movementOf(synthetic, H, "M", 0)!.change).toBe(-60);
  });
});

describe("Streamflow parties", () => {
  it("sender, recipient, escrow and treasury by account index", () => {
    const op = streamflowOps(syntheticCreate()).find((o) => o.op === "Create");
    const p = streamflowParties(op)!;
    expect(p.sender).toBe(SYN.sender);
    expect(p.recipient).toBe(SYN.recipient);
    expect(p.escrow).toBe(SYN.escrow);
    expect(p.treasury).toBe(SYN.treasury);
  });
});

describe("dated statements in the filing (withheld-claim)", () => {
  const text =
    "Community Operations Multisig is for distributing incentive programs voted on by the DAO. Team Cold Multisig is cold storage, earmarked to distribute Team and Investor vesting tokens. We expect this wallet to be empty by July 2025.";
  it("binds 'expect empty by' to the role named last", () => {
    const got = datedCommitments(text, ["Community Operations Multisig", "Team Cold Multisig"]);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ role: "Team Cold Multisig", kind: "empty", by: "2025-07-31" });
  });
  it("period ends", () => {
    expect(periodEnd("July 2025")).toBe("2025-07-31");
    expect(periodEnd("July 15, 2025")).toBe("2025-07-15");
    expect(periodEnd("Q3 2025")).toBe("2025-09-30");
    expect(periodEnd("February 2024")).toBe("2024-02-29");
  });
});

describe("role classes", () => {
  it("community or treasury into team crosses roles; within a class it doesn't", () => {
    expect(roleClass("Team Cold Multisig")).toBe("insider");
    expect(roleClass("Community Operations Multisig")).toBe("community");
    expect(crossesRoles("Team Operations", "Team Cold Multisig")).toBe(false);
    expect(crossesRoles("Community Operations Multisig", "Team Cold Multisig")).toBe(true);
    expect(crossesRoles("Treasury", "Investor vesting")).toBe(true);
    expect(crossesRoles("Team Cold Multisig", "Treasury")).toBe(false);
  });
});

describe("Coingecko transfer rows", () => {
  it("an outgoing row with no recipient is a burn", () => {
    expect(isCgBurn({ direction: "out", to_address: "" })).toBe(true);
    expect(isCgBurn({ direction: "out", to_address: null })).toBe(true);
    expect(isCgBurn({ direction: "out", to_address: "11111111111111111111111111111111" })).toBe(true);
    expect(isCgBurn({ direction: "out", to_address: MAGNA_ACCOUNT })).toBe(false);
    expect(isCgBurn({ direction: "in", to_address: "" })).toBe(false);
  });
});

describe("the claim's date comes from the filing's own sentence", () => {
  it("an 'as of' month that names a later day in the same month is ruled on that day", () => {
    expect(refineAsOf("2026-03", "As of March 2026 the supply circulates. The final unlock occurred on March 16, 2026.")).toBe("2026-03-16");
    expect(refineAsOf("2026-03-01", "as of 16 March 2026")).toBe("2026-03-16");
  });
  it("a day in another month, or a full date, is left alone", () => {
    expect(refineAsOf("2026-03", "As of March 2026; unlocks ended April 2, 2026.")).toBe("2026-03-01");
    expect(refineAsOf("2026-03-10", "on March 16, 2026")).toBe("2026-03-10");
    expect(refineAsOf(null, "x")).toBeNull();
  });
});

const R = (claimId: string, verdict: Ruling["verdict"], extra: Partial<Ruling> = {}): Ruling =>
  ({ claimId, filingId: "f", slug: "s", verdict, rule: "W-201", ruleVersion: 4, headline: `${claimId} headline finding`, said: "said", shows: "shows", explanationRequested: verdict === "differs", exhibits: [ex("e")], checkedAt: "2026-12-03T00:00:00Z", rulingHash: "h-" + claimId, ...extra }) as Ruling;

describe("the publication gate", () => {
  const notice = (claimId: string, review: Notice["review"], id = "N-0042") => ({ id, claimId, review, status: "open" }) as unknown as Notice;
  it("withholds a ruling that asks for an explanation, before and after its notice is filed", () => {
    const set = { filingId: "f", rulings: [R("a-c1", "differs"), R("a-c2", "holds"), R("a-c3", "changed", { explanationRequested: true }), R("a-c4", "changed")] } as unknown as RulingSet;
    const g = gateMap([notice("a-c1", "pending")], [set]);
    expect(g.get("a-c1")).toBe("N-0042");
    expect(g.get("a-c3")).toBe("held for hand-check");
    expect(g.has("a-c2")).toBe(false);
    expect(g.has("a-c4")).toBe(false);
    const pub = gateSet(set, g);
    const c1 = pub.rulings[0];
    expect(c1).toMatchObject({ verdict: "under_review", headline: "Under review (N-0042)", said: "", exhibits: [], withheld: { notice: "N-0042" } });
    expect((c1 as any).rulingHash).toBeUndefined();
    expect(pub.rulings[2].headline).toBe("Under review");
    expect(pub.rulings[2].withheld).toEqual({ notice: "" });
    expect(JSON.stringify(pub)).not.toMatch(/a-c1 headline finding|a-c3 headline finding/);
    expect(pub.counts.under_review).toBe(2);
    expect(pub.counts.differs).toBe(0);
  });
  it("a notice checked by hand releases its ruling", () => {
    const set = { filingId: "f", rulings: [R("a-c1", "differs")] } as unknown as RulingSet;
    const g = gateMap([notice("a-c1", "checked")], [set]);
    expect(g.size).toBe(0);
    expect(gateSet(set, g).rulings[0].verdict).toBe("differs");
  });
  it("scrubs a withheld finding out of a log line", () => {
    const w = [{ claimId: "x-c7", headline: "0 TST since 3 Mar 2026; 12M left" }];
    expect(scrubText("x-c7: Holds → Differs (W-201); x-c8: Holds", w)).toBe("a claim (withheld: under review); x-c8: Holds");
    expect(scrubText("ruled: 0 TST since 3 Mar 2026; 12M left", w)).toBe("ruled: (withheld: under review)");
  });
});

describe("consistency pass, keyed by address", () => {
  it("re-rules an internal-move Holds when the receiving wallet's ruling says the tokens left", () => {
    const row = { at: "2026-09-02T00:00:00Z", tx: "t1", change: -10, balanceAfter: 0, counterparty: "ADDR_B", counterpartyDeclared: "Team Cold Multisig", kind: "out" } as any;
    const a = R("x-c1", "holds", { headline: "Moved to declared Team Cold Multisig 2 Sep 2026; still held there", said: "Team Ops AAAA…BBBB holds 10 X", timeline: [row] });
    // two wallets share the label; only the one at ADDR_B received the tokens
    const decoy = R("x-c2", "holds", { said: "Team Cold Multisig CCCC…DDDD holds 5 X" });
    const b = R("x-c3", "changed", { headline: "0 X since 6 Oct 2026; 10 burned 6 Oct 2026", said: "Team Cold Multisig EEEE…FFFF holds 10 X" });
    const { issues } = consistencyPass([a, decoy, b], new Map([["x-c1", "ADDR_A"], ["x-c2", "ADDR_C"], ["x-c3", "ADDR_B"]]));
    expect(issues).toHaveLength(1);
    expect(a.verdict).toBe("changed");
    expect(a.headline).toMatch(/then 10 burned 6 Oct 2026/);
  });
  it("rewords 'to an undeclared wallet' when the chain shows a burn", () => {
    const burnRow = { at: "2026-10-06T00:00:00Z", tx: "tb", change: -9, balanceAfter: 0, counterparty: null, kind: "burn" } as any;
    const asTransfer = { ...burnRow, kind: "out", counterparty: "Z" };
    const a = R("y-c1", "changed", { headline: "0 X since 6 Oct 2026; 9M to an undeclared wallet 6 Oct 2026", timeline: [asTransfer] });
    const b = R("y-c2", "changed", { timeline: [burnRow] });
    consistencyPass([a, b]);
    expect(a.timeline![0].kind).toBe("burn");
    expect(a.headline).toBe("0 X since 6 Oct 2026; 9M burned 6 Oct 2026");
  });
});

describe("seal ids: one per root", () => {
  it("a second root in the same hour gets its own id", async () => {
    vi.resetModules();
    const files = new Map<string, unknown>();
    vi.doMock("../worker/context", () => ({
      store: { readJSON: async (_a: string, k: string) => files.get(k) ?? null, writeJSON: async (_a: string, k: string, v: unknown) => void files.set(k, v) },
      log: async () => {},
      totals: {},
    }));
    const { sealIdFor } = await import("../worker/notary");
    const now = Date.UTC(2026, 11, 3, 6, 30);
    const h = Math.floor(now / 3600_000);
    expect(await sealIdFor("root1", now)).toBe(`S-${h}`);
    files.set(`seals/S-${h}.json`, { root: "root1" });
    expect(await sealIdFor("root1", now)).toBe(`S-${h}`);
    expect(await sealIdFor("root2", now)).toBe(`S-${h}-2`);
    vi.doUnmock("../worker/context");
  });
});
