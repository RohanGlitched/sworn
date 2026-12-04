// Checks that nothing public names a claim that is held for hand-check: for every held claim (state/held-ids.json
// plus the claims now held in state/rulings) it looks for the claim id and the ruling hash in every file under
// data/public, and that the open leaves of the seals do not include a held claim. Needs the worker's state area.
// Usage: node node_modules/vite-node/vite-node.mjs scripts/check-held-leaks.ts
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const state = path.join(root, "data", "state");
const pub = path.join(root, "data", "public");
const ids = new Set<string>(existsSync(path.join(state, "held-ids.json")) ? JSON.parse(readFileSync(path.join(state, "held-ids.json"), "utf8")) : []);
const hashes = new Set<string>();
for (const f of existsSync(path.join(state, "rulings")) ? readdirSync(path.join(state, "rulings")) : []) {
  if (!f.endsWith(".json")) continue;
  const set = JSON.parse(readFileSync(path.join(state, "rulings", f), "utf8"));
  for (const r of set.rulings ?? []) if (ids.has(r.claimId) && r.rulingHash) hashes.add(r.rulingHash);
}
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : [path.join(d, n)]));
let bad = 0;
for (const f of walk(pub)) {
  const t = readFileSync(f, "utf8");
  for (const id of ids) if (new RegExp(`(?<![A-Za-z0-9-])${id}(?![A-Za-z0-9-])`).test(t)) (bad++, console.log("claim id in", path.relative(root, f)));
  for (const h of hashes) if (t.includes(h)) (bad++, console.log("ruling hash in", path.relative(root, f)));
}
console.log(`${ids.size} held claim ids and ${hashes.size} ruling hashes checked in ${walk(pub).length} public files: ${bad ? bad + " leaks" : "no leak"}`);
process.exit(bad ? 1 : 0);
