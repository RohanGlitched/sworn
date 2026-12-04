// Recomputes every stored ruling hash and the Merkle root of the latest seal, then reads
// the memo transaction from Solana devnet and checks it carries that root.
// Usage: npx tsx scripts/verify-attestation.ts
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { evidenceRootOf, hashRulingObject, leafNode, rootFromNodes, sealNodes } from "../lib/core/hash";
import type { RulingSet, Seal } from "../lib/core/types";

const pub = path.join(process.cwd(), "data", "public");
const seal: Seal = JSON.parse(readFileSync(path.join(pub, "seals", "latest.json"), "utf8"));
const leaves = new Set(sealNodes(seal));

let withheldN = 0;
let ok = 0;
let bad = 0;
let evOk = 0;
let evBad = 0;
let evNone = 0;
// The register is what filings/index.json lists; the demonstration filing sits outside it.
const inRegister = new Set((JSON.parse(readFileSync(path.join(pub, "filings", "index.json"), "utf8")) as { filingId: string }[]).map((m) => m.filingId + ".json"));
for (const f of readdirSync(path.join(pub, "rulings")).filter((x) => inRegister.has(x))) {
  const set: RulingSet = JSON.parse(readFileSync(path.join(pub, "rulings", f), "utf8"));
  for (const r of set.rulings) {
    if (r.verdict !== "under_review") {
      // the evidence root is part of the sealed content: recompute it from the exhibits' response hashes
      if ((r as any).evidenceRoot === undefined) evNone++;
      else if (evidenceRootOf(r.exhibits) === (r as any).evidenceRoot) evOk++;
      else {
        evBad++;
        console.log("evidence root differs", r.claimId);
      }
    }
    if ((r as any).withheld) {
      withheldN++; // shown as "under review": the sealed leaf is of the full ruling, which is published after the hand check
      continue;
    }
    const h = hashRulingObject(r as any);
    if (h === r.rulingHash && leaves.has(leafNode(h))) ok++;
    else {
      bad++;
      console.log("mismatch", r.claimId, h === r.rulingHash ? "not in seal" : "hash differs");
    }
  }
}
const root = rootFromNodes(sealNodes(seal)); // a leaf held for hand-check is only its node, which is all the root needs
console.log(`${ok} rulings hash to a seal leaf, ${bad} do not; ${withheldN} are under review (sealed, published after the hand check).`);
console.log(`${evOk} rulings: evidence root recomputed from their exhibits' hashes and matches; ${evBad} do not; ${evNone} are older rulings with no evidence root.`);
console.log(`root recomputed ${root === seal.root ? "matches" : "DOES NOT match"} ${seal.root}`);

(async () => {
  if (!seal.tx) return console.log("seal has no transaction");
  const res = await fetch(process.env.NOTARY_RPC_URL || "https://api.devnet.solana.com", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [seal.tx, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 0 }] }),
  });
  const j: any = await res.json();
  const logs: string[] = j?.result?.meta?.logMessages ?? [];
  const signer = j?.result?.transaction?.message?.accountKeys?.[0];
  console.log(`devnet tx ${seal.tx}: memo ${logs.some((l) => l.includes(seal.memo)) ? "carries this root" : "NOT FOUND"}, signer ${signer}, slot ${j?.result?.slot}`);
  process.exit(bad || evBad || root !== seal.root ? 1 : 0);
})();
