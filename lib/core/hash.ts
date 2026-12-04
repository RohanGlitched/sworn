import { createHash } from "node:crypto";

/** Canonical JSON: object keys sorted, no whitespace, undefined dropped. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) return "null";
    return JSON.stringify(value ?? null);
  }
  if (Array.isArray(value)) return "[" + value.map((v) => canonical(v === undefined ? null : v)).join(",") + "]";
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonical(obj[k])).join(",") + "}";
}

export function sha256Hex(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

/**
 * Merkle tree over hex leaves. Leaf node = sha256("leaf:" + hex), inner node =
 * sha256("node:" + left + right). An odd node is carried up unchanged.
 * The same rules are implemented in the browser verifier (lib/client/verify.ts).
 */
/** The tree's first level for one ruling hash: sha256("leaf:" + hash). A held leaf is published as this value only. */
export const leafNode = (hex: string): string => sha256Hex("leaf:" + hex);

/** The root over first-level nodes (a withheld claim's leaf is known only as its node). */
export function rootFromNodes(nodes: string[]): string {
  if (nodes.length === 0) return sha256Hex("empty");
  let level = nodes;
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      if (i + 1 < level.length) next.push(sha256Hex("node:" + level[i] + level[i + 1]));
      else next.push(level[i]);
    }
    level = next;
  }
  return level[0];
}

export function merkleRoot(leaves: string[]): string {
  return rootFromNodes(leaves.map(leafNode));
}

export interface ProofStep {
  side: "left" | "right";
  hash: string;
}

export function proofFromNodes(nodes: string[], index: number): ProofStep[] {
  const proof: ProofStep[] = [];
  let level = nodes;
  let idx = index;
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      if (i + 1 < level.length) {
        if (i === idx) proof.push({ side: "right", hash: level[i + 1] });
        if (i + 1 === idx) proof.push({ side: "left", hash: level[i] });
        next.push(sha256Hex("node:" + level[i] + level[i + 1]));
      } else next.push(level[i]);
    }
    idx = Math.floor(idx / 2);
    level = next;
  }
  return proof;
}

export function merkleProof(leaves: string[], index: number): ProofStep[] {
  return proofFromNodes(leaves.map(leafNode), index);
}

/** A public seal leaf: an open one names its claim and ruling hash; a held one is only its node. */
export type SealLeafLike = { claimId?: string; rulingHash?: string; leaf?: string; held?: boolean };

/** The first-level node of every leaf of a (public) seal, held or open. */
export const sealNodes = (seal: { leaves: SealLeafLike[] } | null | undefined): string[] =>
  (seal?.leaves ?? []).map((l) => (l.leaf && l.held ? l.leaf : leafNode(l.rulingHash ?? "")));

/** Are the leaves in ascending leaf-hash order? Then position says nothing about a claim id. */
export const hashOrdered = (leaves: { claimId: string; rulingHash: string }[]): boolean => leaves.every((l, i) => i === 0 || leafNode(leaves[i - 1].rulingHash) <= leafNode(l.rulingHash));

/**
 * The public seal. A seal whose leaves are ordered by claim id and that holds a claim for hand-check
 * would let anyone place the held leaf between its neighbours' ids, so its leaves are not listed: only the
 * root, count, memo and transaction (which the devnet memo proves). A seal ordered by leaf hash lists its
 * leaves, held ones as a hash only.
 */
export function publicSeal<S extends { leaves: { claimId: string; rulingHash: string }[] }>(seal: S, held: (claimId: string) => boolean) {
  const anyHeld = seal.leaves.some((l) => held(l.claimId));
  if (anyHeld && !hashOrdered(seal.leaves)) return { ...seal, leaves: [] as SealLeafLike[], leavesWithheld: true };
  return maskSeal(seal, held);
}

/**
 * The public form of a seal: a claim held for hand-check appears only as { leaf, held: true } (no claim
 * id, no ruling hash). The root and every proof still verify from the nodes. "Commit now, reveal later":
 * once the claim is published, the full leaf (claim id and ruling hash) is shown, and anyone can check
 * that it hashes to the node that was sealed.
 */
export function maskSeal<S extends { leaves: { claimId: string; rulingHash: string }[] }>(seal: S, held: (claimId: string) => boolean): Omit<S, "leaves"> & { leaves: SealLeafLike[] } {
  return { ...seal, leaves: seal.leaves.map((l) => (held(l.claimId) ? { leaf: leafNode(l.rulingHash), held: true } : { claimId: l.claimId, rulingHash: l.rulingHash })) };
}

export function verifyProof(leaf: string, proof: ProofStep[], root: string): boolean {
  let h = sha256Hex("leaf:" + leaf);
  for (const step of proof) h = step.side === "left" ? sha256Hex("node:" + step.hash + h) : sha256Hex("node:" + h + step.hash);
  return h === root;
}

/**
 * The evidence a ruling committed to: Coingecko responses, transactions, and the filing's own
 * text, each by the sha256 of the exact response body. A live account read (getAccountInfo and
 * the like) embeds the slot it was read at and changes every minute, so it is listed on the
 * ruling but not committed. The root is part of the ruling's content, hence of its sealed leaf.
 */
export function evidenceRootOf(exhibits: { source: string; method?: string; sha256?: string }[] | undefined): string | undefined {
  const fixed = new Set(["filing", "arithmetic", "issuer-docs", "coingecko"]);
  const hashes = (exhibits ?? []).filter((e) => e.sha256 && (e.method === "getTransaction" || fixed.has(e.source))).map((e) => e.sha256 as string);
  if (!hashes.length) return undefined;
  return merkleRoot([...new Set(hashes)].sort());
}

/**
 * What a ruling's hash commits to: its content, not when it was read. The run time, slot numbers,
 * call timings and prices at today's rate are left out, so a ruling whose finding hasn't changed
 * keeps its leaf from one hourly run to the next. Exhibits keep their source, call and link, and
 * the sha256 of responses that never change (transactions, the filing's own text).
 * The same rules run in the browser (lib/view/verify.ts).
 */
export function rulingContent(r: Record<string, any>): Record<string, unknown> {
  const txt = (s: unknown) => (typeof s === "string" ? s.replace(/\bslot [\d,]+/g, "slot").replace(/\$[\d.,]+[KMBT]?/g, "$") : s);
  const fixed = new Set(["filing", "arithmetic", "issuer-docs"]);
  return {
    v: 2,
    claimId: r.claimId,
    filingId: r.filingId,
    rule: r.rule,
    ruleVersion: r.ruleVersion,
    verdict: r.verdict,
    headline: txt(r.headline),
    said: txt(r.said),
    shows: txt(r.shows),
    note: txt(r.note),
    tolerance: r.tolerance,
    class: r.class,
    evidenceRoot: r.evidenceRoot,
    explanationRequested: r.explanationRequested,
    delta: r.delta ? { tokens: r.delta.tokens, percent: r.delta.percent } : undefined,
    timeline: (r.timeline ?? []).map((t: any) => ({ tx: t.tx, change: t.change, kind: t.kind })),
    exhibits: (r.exhibits ?? []).map((e: any) => ({ source: e.source, label: txt(e.label), method: e.method, url: e.url, explorer: e.explorer, sha256: e.method === "getTransaction" || fixed.has(e.source) ? e.sha256 : undefined })),
  };
}

/** A ruling's hash: sha256 of the canonical JSON of its content (rulingContent). */
export function hashRulingObject(r: { rulingHash?: string } & Record<string, unknown>, pid?: { publicize<T>(v: T): T } | null): string {
  // version 3: the content is the ruling as the public sees it (claim ids replaced by their public ids), so what a page serves is what the seal commits to
  if (pid) return sha256Hex(canonical({ ...rulingContent(pid.publicize(r) as any), v: 3 }));
  return sha256Hex(canonical(rulingContent(r)));
}
