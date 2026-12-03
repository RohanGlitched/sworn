// Regression tests on real mainnet transactions (fixtures/tx, saved read-only with
// scripts/fetch-fixtures.ts): burns are burns, Streamflow is decoded, a cancel is seen.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { accountBalanceIn, allInstructions, burnedIn, closedIn, decodeStreamflowCreate, movementOf, receiversIn, streamflowOps } from "../lib/core/txparse";
import { consistencyPass } from "../lib/core/consistency";
import { postGuard } from "../lib/extract/guard";
import { aroundDate, outWords, selfCheck } from "../lib/core/verifiers";
import { publicView, apiView, underReview } from "../lib/core/notices";
import type { Claim, Notice, Ruling } from "../lib/core/types";

const tx = (sig: string) => JSON.parse(readFileSync(path.join(__dirname, "..", "fixtures", "tx", `${sig}.json`), "utf8"));
const STREAM_BURN = "4rbViHbmCV35ttMngeC8KBULCMctD7X8mNg3RxfvGwPKyPi7hX8VKpjyJ81AnYuVzzXEsWuNuppcpDY47hnchZNv";
const CLOUD_BURN_1 = "4hrhHhkFxuJUt175ntcg3HTCN45NULo9FNXhMgyUP3EpHCfqBhLeuzUMJjPU1TSCjsxJx6PSgKRXgLUVWvDHgU9H";
const CLOUD_BURN_2 = "3Yt4pQ5jNKtNkkCSBUNHNGpdY2eeJ5ydLkBbnkhpL7ZezxbcfopbYivwAQfwFXZgJttKRe6UFgeQFXR6PvoTf5NZ";
const STRM_CREATE = "synCreateSig";
const STRM_CANCEL = "synCancelSig";

/** The burn instruction's account, mint and the account's owner, read from the tx itself. */
function burnOf(t: any) {
  const ix = allInstructions(t).find((i) => /^burn/.test(i?.parsed?.type ?? ""));
  const account = ix.parsed.info.account as string;
  const bal = accountBalanceIn(t, account)!;
  return { account, mint: ix.parsed.info.mint as string, owner: bal.owner, bal };
}

describe("burns (streamflow-c08, cloud-c06, withheld-claim)", () => {
  for (const [name, sig, amount] of [
    ["STREAM burnChecked, 23 Sep 2026", STREAM_BURN, 699_994_595],
    ["CLOUD burn, 6 Oct 2026 02:43", CLOUD_BURN_1, 250_000_000.066199197],
    ["CLOUD burn, 6 Oct 2026 02:44", CLOUD_BURN_2, 9_321_837.531252302],
  ] as const) {
    it(`${name} is a burn with no receiver`, () => {
      const t = tx(sig);
      const b = burnOf(t);
      const m = movementOf(t, b.owner, b.mint, 9)!;
      expect(m).not.toBeNull();
      expect(m.kind).toBe("burn");
      expect(m.counterparty).toBeNull();
      expect(m.change).toBeCloseTo(-amount, 0);
      expect(burnedIn(t, b.mint, 9, [b.account])).toBeCloseTo(amount, 0);
      expect(receiversIn(t, b.mint, [b.owner]).reduce((s, r) => s + r.amount, 0)).toBeLessThan(1);
    });
  }
  it("a burn is never worded as tokens leaving for a wallet", () => {
    const w = outWords({ at: "2026-09-23T13:47:42Z", tx: STREAM_BURN, change: -699_994_595, counterparty: null, counterpartyDeclared: null, kind: "burn" } as any, "STREAM");
    expect(w).toMatch(/burned/);
    expect(w).not.toMatch(/undeclared|wallet/);
  });
});

describe("Streamflow (t-c9)", () => {
  it("decodes Create: 250M TST from 3 Mar 2025, daily", () => {
    const t = tx(STRM_CREATE);
    const ops = streamflowOps(t);
    expect(ops.map((o) => o.op)).toContain("Create");
    const s = decodeStreamflowCreate(ops.find((o) => o.op === "Create")!.data)!;
    expect(s).not.toBeNull();
    expect(s.start).toBe(1741000000);
    expect(s.period).toBe(86400);
    expect(s.deposited).toBe(250e12);
    expect(s.end).toBeGreaterThan(s.start);
  });
  it("sees the Cancel on 5 Mar 2026 and where the unvested tokens went", () => {
    const t = tx(STRM_CANCEL);
    expect(streamflowOps(t).map((o) => o.op)).toContain("Cancel");
    const escrow = closedIn(t).map((c) => c.account);
    expect(escrow).toContain("SynEscrowTa");
    const back = accountBalanceIn(t, "SynEscrowTa")!;
    const got = receiversIn(t, back.mint, [back.owner]);
    expect(got[0].amount).toBeCloseTo(104_000_000, 3);
  });
});

const R = (x: Partial<Ruling>): Ruling =>
  ({ claimId: "c", filingId: "f", slug: "s", rule: "W-201", ruleVersion: 3, verdict: "holds", headline: "", said: "", shows: "", exhibits: [], checkedAt: "", rulingHash: "", ...x }) as Ruling;

describe("consistency pass", () => {
  it("relabels a transfer that another ruling knows is a burn, and rewords it", () => {
    const a = R({ claimId: "a", verdict: "changed", headline: "699,994,595 STREAM burned", timeline: [{ at: "2026-09-23T13:47:42Z", tx: STREAM_BURN, change: -699_994_595, counterparty: null, counterpartyDeclared: null, kind: "burn" } as any] });
    const b = R({ claimId: "b", verdict: "differs", headline: "0 STREAM since 23 Sep 2026; 699.99M left on 23 Sep 2026 for an undeclared wallet", shows: "sent to an unknown owner", timeline: [{ at: "2026-09-23T13:47:42Z", tx: STREAM_BURN, change: -699_994_595, counterparty: "X", counterpartyDeclared: null } as any] });
    const { issues } = consistencyPass([a, b]);
    expect(issues.length).toBeGreaterThan(0);
    expect(b.timeline![0].kind).toBe("burn");
    expect(b.headline).not.toMatch(/undeclared wallet/);
    expect(b.headline).toMatch(/burned on 23 Sep 2026/);
  });
  it("downgrades an internal-move Holds when the destination's own ruling does not hold", () => {
    const dest = R({ claimId: "d", said: "Treasury 2 AbCd…WxYz holds 10 TST", verdict: "differs", headline: "0 TST since 1 Oct 2026; 10 burned on 1 Oct 2026" });
    const src = R({ claimId: "s", said: "Treasury 1 EfGh…IjKl holds 10 TST", verdict: "holds", headline: "Moved to declared Treasury 2 3 Sep 2026; still held there" });
    consistencyPass([dest, src]);
    expect(src.verdict).toBe("changed");
    expect(src.explanationRequested).toBe(false);
  });
});

const C = (id: string, type: Claim["type"], values: Record<string, unknown>, section = "9"): Claim => ({ id, type, values, section, quote: "q", guard: { status: "kept", checks: [] } }) as unknown as Claim;

describe("G8 post-guard", () => {
  it("strikes a schedule with nothing to compute and dedupes repeats", () => {
    const { kept, struck } = postGuard([C("a", "unlock_schedule", { kind: "vesting", total: 10 }), C("b", "total_supply", { amount: 5 }), C("c", "total_supply", { amount: 5 }), C("d", "unlock_schedule", { vestMonths: 24, total: 100 })]);
    expect(kept.map((c) => c.id)).toEqual(["b", "d"]);
    expect(struck.map((c) => c.id)).toEqual(["a", "c"]);
  });
});

describe("dates in two passages (x-c6)", () => {
  const q1 = "Seed tokens vest over three years after TGE, ending on March 3, 2027, as set out above.";
  const q2 = "The seed schedule ends on March 3, 2026.";
  it("shows each passage up to its date", () => {
    expect(aroundDate(q1, "2027-03-03")).toMatch(/March 3, 2027/);
    expect(aroundDate(q2, "2026-03-03")).toMatch(/March 3, 2026/);
  });
  it("counts 'three years after TGE' from the launch date to pick the likely typo", () => {
    expect(selfCheck([q1, q2], ["2027-03-03", "2026-03-03"], "2023-03-03")).toMatch(/3 Mar 2026 is the likely typo/);
  });
});

describe("notices under review", () => {
  const n = { id: "N-0042", kind: "differs", filingId: "f", slug: "acme", issuer: "Acme", ticker: "ACM", claimId: "acme-c7", section: "8", said: "the quote", shows: "chain shows", rule: "W-201", createdAt: "2026-12-02T00:00:00Z", rulingHash: "h", xText: "post", review: "pending", status: "open", finding: "0 ACM since" } as Notice;
  it("publishes only that it exists", () => {
    expect(underReview(n)).toBe(true);
    const p = publicView(n);
    expect(JSON.stringify(p)).not.toMatch(/the quote|chain shows|0 ACM|post|differs|W-201/);
    expect(p.underReview).toBe(true);
    expect(apiView(p)).toMatchObject({ id: "N-0042", status: "under_review" });
  });
  it("a hand-checked or demonstration notice is shown in full", () => {
    expect(publicView({ ...n, review: "checked" }).shows).toBe("chain shows");
    expect(publicView({ ...n, demo: true }).shows).toBe("chain shows");
  });
});

describe("W-201 on an address with no account (N-0042, t-c9)", async () => {
  const { routeClaim } = await import("../lib/core/verifiers");
  const create = tx(STRM_CREATE);
  const cancel = tx(STRM_CANCEL);
  const ESCROW = "SynEscrowTa";
  const esc = accountBalanceIn(cancel, ESCROW)!;
  const sender = receiversIn(cancel, esc.mint, [esc.owner])[0].owner;
  const ex = (label: string) => ({ source: "solana-rpc" as const, label, at: "2026-12-02T00:00:00Z", method: "getTransaction" });
  const sigs = [
    { signature: STRM_CREATE, blockTime: create.blockTime, slot: create.slot, err: null },
    { signature: STRM_CANCEL, blockTime: cancel.blockTime, slot: cancel.slot, err: null },
  ];
  const fx: any = {
    opts: { noCg: true },
    account: async () => ({ owner: null, exists: false, exhibit: ex("account"), r: { ok: true } }),
    tokenAccount: async () => ({ info: null, exhibit: ex("ta") }),
    tokenBalance: async () => ({ bal: { total: 0, accounts: [], slot: 1 }, exhibit: ex("bal") }),
    cgBalances: async () => ({ ok: false, exhibit: ex("cg") }),
    mint: async () => ({ info: { supply: 1_000_000_000, decimals: 6, mintAuthority: null, freezeAuthority: null, slot: 1 }, exhibit: ex("mint") }),
    allSignatures: async () => ({ sigs, complete: true, exhibit: ex("sigs") }),
    tx: async (s: string) => ({ tx: s === STRM_CREATE ? create : cancel, exhibit: ex("tx " + s.slice(0, 6)) }),
    history: async () => ({ moves: [], exhibits: [], capped: false, total: 0, missing: [] }),
    cgTransfersAll: async () => ({ ok: true, rows: [], exhibits: [], pages: 1, windows: 1, capped: false }),
  };
  const claims = [C("t-c9", "declared_wallet", { address: ESCROW, role: "Reserve lock" }), C("streamflow-c01", "declared_wallet", { address: sender, role: "Treasury" })];
  const meta: any = { slug: "streamflow", filingId: "f", issuer: "Streamflow", ticker: "STREAM", filedDate: "2026-01-26", mint: esc.mint, cluster: "mainnet-beta" };
  const ctx: any = { meta, claims, fx, priceUsd: 0.05, now: new Date("2026-12-02T12:00:00Z") };
  it("a lock its issuer could cancel is Differs, asked as a question", async () => {
    const d = await routeClaim(claims[0]).run(claims[0], ctx);
    expect(d.verdict).toBe("differs");
    expect(d.explanationRequested).toBe(true);
    expect(d.headline).toMatch(/^Lock revocable by the issuer: a Streamflow stream/);
    expect(d.headline).toMatch(/cancelled 5 Mar 2026/);
    expect(d.shows).toMatch(/Explanation requested: .*\?/);
    expect(d.headline).not.toMatch(/No account/);
  });
  it("a wallet not called a lock reads the history and rules Changed: the stream ended early", async () => {
    const c = { ...claims[0], values: { ...claims[0].values, role: "Reserve" } };
    const d = await routeClaim(c).run(c, { ...ctx, claims: [c, claims[1]] });
    expect(d.verdict).toBe("changed");
    expect(d.explanationRequested).toBe(false);
    expect(d.headline).toMatch(/^Lock ended early: Streamflow contract cancelled 5 Mar 2026, 104.0M returned to declared Treasury/);
    expect(d.shows).toMatch(/2 transactions/);
  });
  it("an address with no history at all is still 'No account'", async () => {
    const d = await routeClaim(claims[0]).run(claims[0], { ...ctx, fx: { ...fx, allSignatures: async () => ({ sigs: [], complete: true, exhibit: ex("sigs") }) } });
    expect(d.verdict).toBe("differs");
    expect(d.headline).toBe("No account at this address");
  });
});
