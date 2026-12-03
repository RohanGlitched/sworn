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
export function merkleRoot(leaves: string[]): string {
  if (leaves.length === 0) return sha256Hex("empty");
  let level = leaves.map((l) => sha256Hex("leaf:" + l));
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

export interface ProofStep {
  side: "left" | "right";
  hash: string;
}

export function merkleProof(leaves: string[], index: number): ProofStep[] {
  const proof: ProofStep[] = [];
  let level = leaves.map((l) => sha256Hex("leaf:" + l));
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
export function hashRulingObject(r: { rulingHash?: string } & Record<string, unknown>): string {
  return sha256Hex(canonical(rulingContent(r)));
}
