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

/** A ruling's hash: sha256 of its canonical JSON without the hash field. */
export function hashRulingObject(r: { rulingHash?: string } & Record<string, unknown>): string {
  const { rulingHash, ...rest } = r;
  return sha256Hex(canonical(rest));
}
