// Recomputes every published ruling hash of the committed snapshot (data/public) and the Merkle root of its latest seal,
// then reads the memo transaction from Solana devnet and checks it carries that root. Nothing but the published files and
// devnet is trusted.
//
// A claim held for hand-check is published as a seal leaf only: { leaf, held: true }, the tree node sha256("leaf:" + ruling
// hash), with no claim id and no ruling hash. Its wording is not published, so its hash can't be recomputed here; its node
// still goes into the root, so the root check covers it. The script counts these leaves and says so.
//
// Ruling hashes are version 3: sha256 of the canonical ruling content with v: 3, over the ruling as the public sees it
// (public claim ids, lib/core/hash.ts). The snapshot carries public ids already, so the content is hashed as published.
// Usage: npx tsx scripts/verify-attestation.ts
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { canonical, evidenceRootOf, leafNode, rootFromNodes, rulingContent, sealNodes, sha256Hex } from "../lib/core/hash";
import type { RulingSet, Seal } from "../lib/core/types";

const pub = path.join(process.cwd(), "data", "public");
const seal: Seal = JSON.parse(readFileSync(path.join(pub, "seals", "latest.json"), "utf8"));
const nodes = sealNodes(seal);
const nodeSet = new Set(nodes);
const heldLeaves = (seal.leaves as { held?: boolean }[]).filter((l) => l.held).length;
const v3 = (r: Record<string, unknown>) => sha256Hex(canonical({ ...rulingContent(r), v: 3 }));

let heldRows = 0;
let ok = 0;
let bad = 0;
let evOk = 0;
let evBad = 0;
let evNone = 0;
// The register is what filings/index.json lists; the demonstration filing sits outside it.
const inRegister = new Set((JSON.parse(readFileSync(path.join(pub, "filings", "index.json"), "utf8")) as { filingId: string; demo?: boolean }[]).filter((m) => !m.demo).map((m) => m.filingId + ".json"));
const used = new Set<string>();
for (const f of readdirSync(path.join(pub, "rulings")).filter((x) => inRegister.has(x))) {
  const set: RulingSet = JSON.parse(readFileSync(path.join(pub, "rulings", f), "utf8"));
  for (const r of set.rulings) {
    if (r.verdict === "under_review" || (r as any).withheld) {
      heldRows++; // a row held for hand-check: no wording, no hash; its sealed leaf is one of the held leaves
      continue;
    }
    // the evidence root is part of the sealed content: recompute it from the exhibits' response hashes
    if ((r as any).evidenceRoot === undefined) evNone++;
    else if (evidenceRootOf(r.exhibits) === (r as any).evidenceRoot) evOk++;
    else {
      evBad++;
      console.log("evidence root differs", r.claimId);
    }
    const h = v3(r as any);
    if (h === r.rulingHash && nodeSet.has(leafNode(h))) {
      ok++;
      used.add(leafNode(h));
    } else {
      bad++;
      console.log("mismatch", r.claimId, h === r.rulingHash ? `not in seal ${seal.id}` : "hash differs from the published rulingHash");
    }
  }
}
const root = rootFromNodes(nodes);
const openLeaves = nodes.length - heldLeaves;
console.log(`Seal ${seal.id}: ${nodes.length} leaves, ${openLeaves} open (claim id and ruling hash published), ${heldLeaves} held for hand-check (published as the leaf hash only).`);
console.log(`${ok} published rulings hash to an open leaf of the seal, ${bad} do not.`);
console.log(`${heldRows} rows are held for hand-check: their wording is not published, so their hashes can't be recomputed; their ${heldLeaves} sealed leaves enter the root below as hashes.`);
if (openLeaves !== used.size) console.log(`${openLeaves - used.size} open leaves are not matched by a published ruling.`);
console.log(`${evOk} rulings: evidence root recomputed from their exhibits' hashes and matches; ${evBad} do not; ${evNone} are older rulings with no evidence root.`);
console.log(`Root recomputed from all ${nodes.length} leaves (open and held) ${root === seal.root ? "matches" : "DOES NOT match"} ${seal.root}`);

(async () => {
  let memoOk = false;
  if (!seal.tx) console.log("seal has no transaction");
  else {
    const res = await fetch(process.env.NOTARY_RPC_URL || "https://api.devnet.solana.com", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [seal.tx, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 0 }] }),
    });
    const j: any = await res.json();
    const logs: string[] = j?.result?.meta?.logMessages ?? [];
    const signer = j?.result?.transaction?.message?.accountKeys?.[0];
    memoOk = logs.some((l) => l.includes(seal.memo));
    console.log(`devnet tx ${seal.tx}: memo ${memoOk ? "carries this root" : "NOT FOUND"}, signer ${signer}, slot ${j?.result?.slot}`);
  }
  const pass = !bad && !evBad && root === seal.root && memoOk && openLeaves === used.size;
  console.log(pass ? "PASS: every published ruling is in the seal, the root matches, and the devnet memo carries it." : "FAIL: see the lines above.");
  process.exit(pass ? 0 : 1);
})();
