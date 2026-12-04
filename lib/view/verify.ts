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
    evidenceRoot: r.evidenceRoot,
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
  return rootFromNodes(await Promise.all(leaves.map((l) => sha256Hex("leaf:" + l))));
}

/** The root over first-level nodes (a leaf held for hand-check is published only as its node). */
export async function rootFromNodes(nodes: string[]): Promise<string> {
  if (!nodes.length) return sha256Hex("empty");
  let level = nodes;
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

/**
 * Check rulings against the seal they cite (sealId: the seal the rulings API proved them against, read in the same request).
 * Without a sealId the latest seal is used. pageSealId is the seal the page was rendered with: when the register has been
 * re-sealed since, the report says so, since the rulings checked are the current ones.
 */
export async function verifySeal(rulings: { claimId: string; ruling: Record<string, unknown> }[], sealId?: string | null, pageSealId?: string | null): Promise<VerifyReport> {
  const lines: VerifyReport["lines"] = [];
  const res = await fetch(sealId ? `/api/seal?id=${encodeURIComponent(sealId)}` : "/api/seal", { cache: "no-store" });
  if (!res.ok) return { ok: false, lines: [{ ok: false, text: "Could not load the seal from Sworn. Try again." }] };
  const seal = await res.json();
  if (pageSealId && pageSealId !== seal.id) lines.push({ text: `This page was drawn at seal ${pageSealId}; the register has been sealed again since, as ${seal.id}. The check below reads the rulings as they are now. Reload the page to see them.` });
  // an open leaf names its claim and ruling hash; a held one is only { leaf, held: true } (its tree node)
  const nodes: string[] = await Promise.all(seal.leaves.map(async (l: any) => (l.held && l.leaf ? l.leaf : await sha256Hex("leaf:" + (l.rulingHash ?? "")))));
  const leafSet = new Set<string>(seal.leaves.filter((l: any) => !l.held).map((l: any) => l.rulingHash));

  // A withheld ruling (its notice is under review) is published without its wording, so its hash can't be
  // recomputed here. Its sealed hash is still checked as a leaf, and it still counts toward the root.
  const held = rulings.filter(({ ruling }) => (ruling as any).verdict === "under_review" || (ruling as any).withheld);
  const open = rulings.filter((x) => !held.includes(x));
  let matched = 0;
  for (const { ruling } of open) {
    const { rulingHash } = ruling as any;
    // version 3 commits to the ruling as served (public claim ids); version 2 (older seals) to the internal ids, which the page no longer carries
    const h = await sha256Hex(canonical({ ...rulingContent(ruling as any), v: 3 }));
    if (h === rulingHash && leafSet.has(h)) matched++;
  }
  if (open.length && !seal.leavesWithheld) lines.push({ ok: matched === open.length, text: `${matched} of ${open.length} ${open.length === 1 ? "ruling" : "rulings"} on this page hash to a leaf of seal ${seal.id}.` });
  const heldLeaves = seal.leaves.filter((l: any) => l.held).length;
  if (held.length || heldLeaves) lines.push({ text: `${heldLeaves} ${heldLeaves === 1 ? "leaf is" : "leaves are"} held for hand-check: sealed in the root as a hash only, with no claim id and no ruling hash. The wording is revealed after the hand check, and anyone can then check that it hashes to the sealed leaf.` });

  if (seal.leavesWithheld) {
    lines.push({ text: "This is an earlier seal that holds a claim for hand-check, so its leaves are not listed (their order would say which claim it is). Its root is the one in the memo below; the latest seal lists every leaf." });
  } else {
    const root = await rootFromNodes(nodes);
    const rootOk = root === seal.root;
    lines.push({ ok: rootOk, text: rootOk ? `Root recomputed from ${nodes.length} leaves: ${root.slice(0, 16)}…, matches.` : `Root recomputed as ${root.slice(0, 16)}…, which does not match ${String(seal.root).slice(0, 16)}….` });
  }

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
