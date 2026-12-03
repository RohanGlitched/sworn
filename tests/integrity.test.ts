// Integrity rules: what a withheld or never-reviewed notice may show, the notary's opt-in, and
// C-102 (a finding about Coingecko's data, never about an issuer).
import { describe, expect, it } from "vitest";
import { asksExplanation, HELD, withheldRuling } from "../lib/core/publication";
import { apiView, neverReviewed, publicView, STUB_REASON } from "../lib/core/notices";
import type { Notice, Ruling } from "../lib/core/types";

const N = (x: Partial<Notice>): Notice =>
  ({ id: "N-0042", kind: "differs", filingId: "f", slug: "acme", issuer: "Acme", ticker: "ACM", claimId: "acme-c7", section: "8", said: "the quote", shows: "chain shows X", rule: "W-201", createdAt: "2026-12-02T00:00:00Z", rulingHash: "h", xText: "post", review: "pending", status: "withdrawn", finding: "0 ACM since March", withdrawnAt: "2026-12-03T00:00:00Z", withdrawnReason: "a long private reason about 123 ACM", ...x }) as Notice;

describe("a notice withdrawn before any hand check is a stub", () => {
  it("publicView carries no claim, quote, finding, rule, post text or reason", () => {
    const n = N({});
    expect(neverReviewed(n)).toBe(true);
    const p = publicView(n);
    expect(p.stub).toBe(true);
    expect(p.withdrawnReason).toBe(STUB_REASON);
    expect(JSON.stringify(p)).not.toMatch(/the quote|chain shows|0 ACM|W-201|post|private reason|123 ACM|acme-c7/);
    expect(JSON.stringify(apiView(p))).not.toMatch(/the quote|chain shows|0 ACM|W-201|private reason|acme-c7/);
  });
  it("a hand-checked or demonstration withdrawal keeps its reason", () => {
    expect(publicView(N({ review: "checked" })).withdrawnReason).toMatch(/private reason/);
    expect(publicView(N({ demo: true })).withdrawnReason).toMatch(/private reason/);
  });
});

describe("a withheld ruling", () => {
  const r = { claimId: "acme-c7", filingId: "f", slug: "acme", rule: "W-201", ruleVersion: 5, verdict: "differs", headline: "0 ACM since March", said: "q", shows: "finding", exhibits: [{}], checkedAt: "t", rulingHash: "h" } as unknown as Ruling;
  it("shows no rule code and no rule version, whatever the notice", () => {
    for (const notice of ["N-0042", HELD]) {
      const w = withheldRuling(r, notice);
      expect(w.rule).toBe("");
      expect(w.ruleVersion).toBe(0);
      expect(JSON.stringify(w)).not.toMatch(/W-201|0 ACM|finding/);
    }
  });
  it("without a notice number it says held for hand-check, never an empty 'Under review ()'", () => {
    const w = withheldRuling(r, HELD);
    expect(w.headline).not.toMatch(/\(\)/);
    expect(w.shows).toMatch(/^Held for hand-check/);
    expect(w.withheld).toEqual({ notice: "" });
  });
});

describe("C-102", () => {
  it("is never an explanation request", () => {
    expect(asksExplanation({ verdict: "differs", explanationRequested: true, rule: "C-102" })).toBe(false);
    expect(asksExplanation({ verdict: "differs", explanationRequested: true, rule: "W-201" })).toBe(true);
  });
});

describe("the notary signs only when NOTARY_ENABLED=1", () => {
  it("sendMemo refuses without it", async () => {
    const was = process.env.NOTARY_ENABLED;
    delete process.env.NOTARY_ENABLED;
    const { sendMemo, notaryEnabled, loadNotary } = await import("../worker/notary");
    expect(notaryEnabled()).toBe(false);
    await expect(sendMemo("sworn:v1:test")).rejects.toThrow(/disabled/);
    expect(() => loadNotary()).toThrow(/disabled/);
    if (was !== undefined) process.env.NOTARY_ENABLED = was;
  });
});

describe("the committed register data", async () => {
  const { readFileSync, existsSync } = await import("node:fs");
  const path = await import("node:path");
  const f = path.join(process.cwd(), "data", "public", "notices.json");
  const all: any[] = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : [];
  it("holds every never-reviewed withdrawn notice as a stub", () => {
    for (const n of all.filter((x) => !x.demo && x.status === "withdrawn" && x.review !== "checked")) {
      expect(n.stub, n.id).toBe(true);
      expect(n.withdrawnReason).toBe(STUB_REASON);
      expect(n.said + n.shows + n.xText + n.claimId).toBe("");
    }
  });
});

describe("a withheld row never carries its claim id", () => {
  it("uses an opaque id built from the ruling hash", () => {
    const r = { claimId: "acme-c7", filingId: "f", slug: "acme", rule: "W-201", ruleVersion: 3, verdict: "differs", headline: "h", said: "s", shows: "x", exhibits: [], checkedAt: "t", rulingHash: "abcdef0123456789" } as unknown as Ruling;
    const w = withheldRuling(r, "N-0042");
    expect(w.claimId).toBe("held-abcdef01");
    expect(JSON.stringify(w)).not.toContain("acme-c7");
  });
});
