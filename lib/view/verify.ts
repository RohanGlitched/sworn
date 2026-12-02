// Browser-side seal check: recompute ruling hashes and the Merkle root with WebCrypto,
// then read the memo transaction from Solana devnet and compare. Same rules as lib/core/hash.ts.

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

/** Same as rulingContent in lib/core/hash.ts: what a ruling's hash commits to. */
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
    explanationRequested: r.explanationRequested,
    delta: r.delta ? { tokens: r.delta.tokens, percent: r.delta.percent } : undefined,
    timeline: (r.timeline ?? []).map((t: any) => ({ tx: t.tx, change: t.change, kind: t.kind })),
    exhibits: (r.exhibits ?? []).map((e: any) => ({ source: e.source, label: txt(e.label), method: e.method, url: e.url, explorer: e.explorer, sha256: e.method === "getTransaction" || fixed.has(e.source) ? e.sha256 : undefined })),
  };
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function merkleRoot(leaves: string[]): Promise<string> {
  if (!leaves.length) return sha256Hex("empty");
  let level = await Promise.all(leaves.map((l) => sha256Hex("leaf:" + l)));
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? await sha256Hex("node:" + level[i] + level[i + 1]) : level[i]);
    level = next;
  }
  return level[0];
}

export interface VerifyReport {
  ok: boolean;
  lines: { ok?: boolean; text: string }[];
}

const DEVNET_RPC = "https://api.devnet.solana.com";

export async function verifySeal(rulings: { claimId: string; ruling: Record<string, unknown> }[]): Promise<VerifyReport> {
  const lines: VerifyReport["lines"] = [];
  const res = await fetch("/api/seal", { cache: "no-store" });
  if (!res.ok) return { ok: false, lines: [{ ok: false, text: "Could not load the seal from Sworn. Try again." }] };
  const seal = await res.json();
  const leafHashes: string[] = seal.leaves.map((l: any) => l.rulingHash);
  const leafSet = new Set(leafHashes);

  let matched = 0;
  for (const { ruling } of rulings) {
    const { rulingHash } = ruling as any;
    const h = await sha256Hex(canonical(rulingContent(ruling as any)));
    if (h === rulingHash && leafSet.has(h)) matched++;
  }
  if (rulings.length) lines.push({ ok: matched === rulings.length, text: `${matched} of ${rulings.length} rulings on this page hash to a leaf of the seal.` });

  const root = await merkleRoot(leafHashes);
  const rootOk = root === seal.root;
  lines.push({ ok: rootOk, text: rootOk ? `Root recomputed from ${leafHashes.length} leaves: ${root.slice(0, 16)}…, matches.` : `Root recomputed as ${root.slice(0, 16)}…, which does not match ${String(seal.root).slice(0, 16)}….` });

  try {
    const r = await fetch(DEVNET_RPC, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [seal.tx, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 0 }] }),
    });
    const j = await r.json();
    const logs: string[] = j?.result?.meta?.logMessages ?? [];
    const hit = logs.some((l) => l.includes(seal.memo));
    lines.push({ ok: hit, text: hit ? `Devnet transaction ${String(seal.tx).slice(0, 8)}… carries the memo with this root (slot ${j.result.slot}).` : "The devnet transaction was read but its memo does not carry this root." });
  } catch {
    lines.push({ text: "Your browser could not reach Solana devnet RPC. Open the transaction on Solana Explorer to read the memo." });
  }
  return { ok: lines.every((l) => l.ok !== false), lines };
}
