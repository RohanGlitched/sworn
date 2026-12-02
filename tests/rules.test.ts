import { describe, expect, it } from "vitest";
import { transferWindows } from "../lib/core/cg";
import { parseBlocks } from "../lib/core/filing";
import { slotFor, type DemoRun } from "../lib/core/demo";
import { postable, type FilingMeta, type Notice } from "../lib/core/types";
import { guardClaims, mergeAllocationRows, percentBase } from "../lib/extract/guard";
import { evalExpr, isNegligible } from "../lib/core/verifiers";
import { needsNotice, xText } from "../worker/crier";

describe("percentBase", () => {
  it("reads a share of supply", () => {
    expect(percentBase("Team holds 25% of the total supply.", 25)).toBe("supply");
    expect(percentBase("20% of total token supply is reserved", 20)).toBe("supply");
  });
  it("reads a share of revenue or fees", () => {
    expect(percentBase("50% of protocol fees are used to buy back the token", 50)).toBe("revenue");
    expect(percentBase("Revenue share: 12% of fees", 12)).toBe("revenue");
  });
  it("returns null when the quote doesn't say", () => {
    expect(percentBase("A 14% allocation was made.", 14)).toBe(null);
  });
});

describe("transferWindows", () => {
  const now = new Date("2026-12-02T10:00:00Z");
  it("clamps to today and splits into windows of 30 days or less", () => {
    const w = transferWindows("2026-09-01", "2027-06-30", now);
    expect(w[0].from).toBe("2026-09-01");
    expect(w[w.length - 1].to).toBe("2026-12-02");
    for (const x of w) {
      const days = (Date.parse(x.to) - Date.parse(x.from)) / 86400_000 + 1;
      expect(days).toBeLessThanOrEqual(30);
    }
    for (let i = 1; i < w.length; i++) expect(Date.parse(w[i].from) - Date.parse(w[i - 1].to)).toBe(86400_000);
  });
  it("is empty when the range starts after today", () => {
    expect(transferWindows("2027-01-01", "2027-02-01", now)).toEqual([]);
  });
});

describe("isNegligible (dust)", () => {
  it("counts a balance under 0.01% of supply and under $1,000 as dust", () => {
    expect(isNegligible(50_000, 1_000_000_000, 0.01)).toBe(true); // 0.005%, $500
    expect(isNegligible(50_000, 1_000_000_000, 1)).toBe(false); // $50,000
    expect(isNegligible(200_000, 1_000_000_000, 0.001)).toBe(false); // 0.02% of supply
    expect(isNegligible(0, 1_000_000_000, 1)).toBe(true);
  });
});

describe("evalExpr", () => {
  it("evaluates the filing's own arithmetic", () => {
    const r = evalExpr("100 + 200 = 300");
    expect(r?.lhs).toBe(300);
    expect(r?.rhs).toBe(300);
  });
});

const meta: FilingMeta = {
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
  coingeckoId: "test",
  mint: "DT9SjdPphTLEhjt9YawPbj45xWgjD9uiT6NzZfLG8Eoy",
};

const md = `<!--\nFiling id: f\n-->\n# Token Transparency Filing — Test\n\n## Supply\n\n### 7. Initial Allocation\n\n| Bucket | Amount | Share |\n| --- | --- | --- |\n| Treasury | 600,000,000 | 60% |\n| Team | 400,000,000 | 40% |\n\nThe total supply is 1,000,000,000 TST.\n\nThe mint is DT9SjdPphTLEhjt9YawPbj45xWgjD9uiT6NzZfLG8Eoy and it is the treasury wallet.\n\n50% of protocol fees buy back TST.\n`;

describe("guard", () => {
  const blocks = parseBlocks(md);
  it("merges one-row allocation claims from the same section into one table", () => {
    const merged = mergeAllocationRows([
      { section: "7", quote: "Treasury | 600,000,000 | 60%", type: "allocation_table", commitment: "state", values: { rows: [{ label: "Treasury", amount: 600000000, percent: 60 }] } } as any,
      { section: "7", quote: "Team | 400,000,000 | 40%", type: "allocation_table", commitment: "state", values: { rows: [{ label: "Team", amount: 400000000, percent: 40 }] } } as any,
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].values.rows).toHaveLength(2);
  });
  it("strikes duplicates, a mint given a wallet role, and a buyback percent of supply", () => {
    const { kept, struck } = guardClaims(
      meta,
      blocks,
      [
        { section: "7", quote: "The total supply is 1,000,000,000 TST.", type: "total_supply", commitment: "state", values: { amount: 1000000000 } },
        { section: "7", quote: "The total supply is 1,000,000,000 TST.", type: "total_supply", commitment: "state", values: { amount: 1000000000 } },
        { section: "7", quote: "The mint is DT9SjdPphTLEhjt9YawPbj45xWgjD9uiT6NzZfLG8Eoy and it is the treasury wallet.", type: "declared_wallet", commitment: "state", values: { address: meta.mint, role: "treasury" } },
        { section: "7", quote: "Treasury | 600,000,000 | 60%", type: "buyback", commitment: "state", values: { percent: 60 } },
        { section: "7", quote: "50% of protocol fees buy back TST.", type: "buyback", commitment: "forward", values: { percent: 50 } },
      ] as any,
      "model",
    );
    const why = (i: number) => struck[i].guard.checks.filter((c) => !c.ok).map((c) => c.rule.slice(0, 2)).join(",");
    expect(kept.filter((k) => k.source !== "rules").map((k) => k.type)).toEqual(["total_supply", "buyback"]);
    expect(struck).toHaveLength(3);
    expect(why(0)).toContain("G7");
    expect(why(1)).toContain("G6");
    expect(why(2)).toContain("G6");
  });
});

describe("notices", () => {
  const base: Notice = {
    id: "N-0042",
    kind: "differs",
    filingId: "f",
    slug: "acme",
    issuer: "Acme",
    ticker: "ACM",
    claimId: "acme-c7",
    section: "11",
    said: "",
    shows: "",
    rule: "W-201",
    createdAt: "2026-12-01T00:00:00Z",
    rulingHash: "h",
    xText: "",
    review: "pending",
    finding: "0 ACM since 3 Mar 2026, after 11,000,000 left for an undeclared wallet",
    authoredBy: "Issuer",
  };
  it("builds the post from fields: finding first, at most 270 characters, no tags", () => {
    const t = xText(base, "declared Foundation Wallet HLks...c8Fo", "https://sworn-three.vercel.app");
    expect(t.length).toBeLessThanOrEqual(270);
    expect(t).toContain(base.finding!);
    expect(t).toContain("written by the issuer");
    expect(t).not.toMatch(/[@#]/);
    const long = xText({ ...base, finding: "x".repeat(240) }, "declared wallet", "https://sworn-three.vercel.app");
    expect(long.length).toBeLessThanOrEqual(400);
    expect(long).toContain("x".repeat(240));
  });
  it("names Blockworks when Blockworks prepared the filing", () => {
    expect(xText({ ...base, authoredBy: "Blockworks" }, "", "https://s")).toContain("filing prepared by Blockworks");
  });
  it("gates posting on a hand check and 48 h notice to the issuer", () => {
    const now = Date.parse("2026-12-05T00:00:00Z");
    expect(postable(base, now).ok).toBe(false);
    expect(postable({ ...base, review: "checked" }, now).ok).toBe(false);
    expect(postable({ ...base, review: "checked", issuerNotifiedAt: "2026-12-04T00:00:00Z" }, now).ok).toBe(false);
    expect(postable({ ...base, review: "checked", issuerNotifiedAt: "2026-12-02T00:00:00Z" }, now).ok).toBe(true);
    expect(postable({ ...base, review: "checked", issuerNotifiedAt: "2026-12-02T00:00:00Z", status: "withdrawn" }, now).ok).toBe(false);
    expect(postable({ ...base, demo: true }, now).ok).toBe(true);
  });
  it("files notices for findings that ask for an answer only", () => {
    const r = (verdict: string, explanationRequested = true) => ({ verdict, explanationRequested }) as any;
    expect(needsNotice(r("differs"))).toBe("differs");
    expect(needsNotice(r("doesnt_add_up"))).toBe("doesnt_add_up");
    expect(needsNotice(r("changed", false))).toBe(null);
    expect(needsNotice(r("changed", true))).toBe("changed");
    expect(needsNotice(r("holds"))).toBe(null);
    expect(needsNotice(r("cant_check"))).toBe(null);
  });
});

describe("demonstration slots", () => {
  const now = Date.parse("2026-12-02T12:00:00Z");
  const run = (min: number, extra: Partial<DemoRun> = {}): DemoRun => ({ id: "D" + min, trigger: "trigger: request from /demo", sentAt: new Date(now - min * 60_000).toISOString(), cureRuledAt: new Date(now - min * 60_000 + 150_000).toISOString(), ...extra });
  it("allows one staging every 10 minutes", () => {
    expect(slotFor([run(4)], now).ok).toBe(false);
    expect(slotFor([run(11)], now).ok).toBe(true);
  });
  it("ignores latency bench runs", () => {
    expect(slotFor([run(1, { trigger: "trigger: manual (CLI latency bench 1/20)" })], now).ok).toBe(true);
  });
  it("caps the day at 40", () => {
    const many = Array.from({ length: 40 }, (_, i) => run(11 + i * 11));
    expect(slotFor(many, now).ok).toBe(false);
  });
});
