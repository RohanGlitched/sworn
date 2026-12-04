// Integrity rules: what a withheld or never-reviewed notice may show, the notary's opt-in, and
// C-102 (a finding about Coingecko's data, never about an issuer).
import { describe, expect, it } from "vitest";
import { asksExplanation, gateSet, HELD, heldId, redactHeld, setHeldSalt, withheldRuling } from "../lib/core/publication";
import { hashOrdered, leafNode, maskSeal, publicSeal, merkleRoot, proofFromNodes, rootFromNodes, sealNodes, sha256Hex, verifyProof } from "../lib/core/hash";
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

describe("a withheld row never carries its claim id or ruling hash", () => {
  const H = "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
  const row = { claimId: "acme-c7", filingId: "f", slug: "acme", rule: "W-201", ruleVersion: 3, verdict: "differs", headline: "h", said: "s", shows: "x", exhibits: [], checkedAt: "t", rulingHash: H, evidenceRoot: "e".repeat(64) } as unknown as Ruling;
  it("uses a salted opaque id and drops the ruling hash and evidence root", () => {
    setHeldSalt("test-salt-not-in-the-repo");
    const w = withheldRuling(row, "N-0042");
    expect(w.claimId).toBe(`held-${sha256Hex("test-salt-not-in-the-repo" + H).slice(0, 8)}`);
    expect(w.claimId).not.toBe(`held-${H.slice(0, 8)}`); // not a prefix of the ruling hash: it cannot be joined to a leaf
    const j = JSON.stringify(w);
    for (const x of ["acme-c7", H, "e".repeat(64), H.slice(0, 8)]) expect(j).not.toContain(x);
    expect(withheldRuling(w, "N-0042").claimId).toBe(w.claimId); // an already-held row keeps its id
  });
  it("a public ruling that names a held claim says 'a claim held for hand check'", () => {
    const other = { ...row, claimId: "acme-c8", verdict: "holds", rulingHash: "1".repeat(64), shows: 'allocates "Treasury" (acme-c7). The row duplicates acme-c7.' } as unknown as Ruling;
    const set = gateSet({ slug: "acme", filingId: "f", ruledAt: "t", rulings: [row, other], counts: {} } as any, new Map([["acme-c7", "N-0042"]]));
    const j = JSON.stringify(set);
    expect(j).not.toContain("acme-c7");
    expect(j).toContain("a claim held for hand check");
    expect(redactHeld({ n: "see acme-c70" }, ["acme-c7"]).n).toBe("see acme-c70"); // only the whole id
  });
});

describe("a seal publishes a held leaf as a hash only; the root and proofs still verify", () => {
  const leaves = ["acme-c1", "acme-c2", "acme-c7", "acme-c9", "acme-c10"].map((c, i) => ({ claimId: c, rulingHash: sha256Hex("ruling" + i) }));
  const full = { id: "S-1", root: merkleRoot(leaves.map((l) => l.rulingHash)), count: leaves.length, leaves, memo: "m", cluster: "devnet" as const, at: "t" };
  const pub = maskSeal(full, (id) => id === "acme-c7");
  it("no held claim id or ruling hash appears anywhere in the public seal", () => {
    const j = JSON.stringify(pub);
    expect(j).not.toContain("acme-c7\"");
    expect(j).not.toContain(leaves[2].rulingHash);
    expect(pub.leaves[2]).toEqual({ leaf: leafNode(leaves[2].rulingHash), held: true });
    expect(pub.leaves[1]).toEqual(leaves[1]);
  });
  it("the root recomputes from the public seal, and every proof verifies, held or open", () => {
    const nodes = sealNodes(pub as any);
    expect(rootFromNodes(nodes)).toBe(full.root);
    for (let i = 0; i < nodes.length; i++) {
      const steps = proofFromNodes(nodes, i);
      expect(verifyProof(leaves[i].rulingHash, steps, full.root)).toBe(true);
    }
  });
  it("reveal later: the published preimage hashes to the sealed leaf", () => {
    const held = (pub.leaves[2] as any).leaf;
    expect(leafNode(leaves[2].rulingHash)).toBe(held);
  });
});

describe("a public seal's leaf order does not place a held claim", () => {
  const mk = () => Array.from({ length: 40 }, (_, i) => ({ claimId: `acme-c${String(i + 1).padStart(2, "0")}`, rulingHash: sha256Hex("r" + i) }));
  const heldId = "acme-c20";
  const seal = (leaves: { claimId: string; rulingHash: string }[]) => ({ id: "S", root: merkleRoot(leaves.map((l) => l.rulingHash)), count: leaves.length, leaves, memo: "m", cluster: "devnet" as const, at: "t" });
  it("a seal ordered by claim id that holds a claim lists no leaves", () => {
    const byId = [...mk()].sort((a, b) => (a.claimId < b.claimId ? -1 : 1));
    const pub: any = publicSeal(seal(byId), (id) => id === heldId);
    expect(pub.leavesWithheld).toBe(true);
    expect(pub.leaves).toEqual([]);
    expect(JSON.stringify(pub)).not.toContain("acme-c19");
  });
  it("a seal ordered by leaf hash lists its leaves, and no open leaf's id lets you infer the held leaf's id from its position", () => {
    const byHash = [...mk()].sort((a, b) => (leafNode(a.rulingHash) < leafNode(b.rulingHash) ? -1 : 1));
    expect(hashOrdered(byHash)).toBe(true);
    const pub: any = publicSeal(seal(byHash), (id) => id === heldId);
    expect(pub.leavesWithheld).toBeUndefined();
    const at = pub.leaves.findIndex((l: any) => l.held);
    const before = pub.leaves[at - 1]?.claimId, after = pub.leaves[at + 1]?.claimId;
    // the neighbours are not the held claim's neighbours by id (acme-c19 and acme-c21)
    expect([before, after]).not.toEqual(["acme-c19", "acme-c21"]);
    // the open leaves are not in claim-id order, so order carries no information about ids
    const ids = pub.leaves.filter((l: any) => !l.held).map((l: any) => l.claimId);
    expect(ids).not.toEqual([...ids].sort());
    expect(rootFromNodes(sealNodes(pub))).toBe(merkleRoot(byHash.map((l) => l.rulingHash)));
  });
});
