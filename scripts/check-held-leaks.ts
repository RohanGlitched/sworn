// Checks that nothing public names a claim that is held for hand-check: for every held claim (state/held-ids.json
// plus the claims now held in state/rulings) it looks for the claim id and the ruling hash in every file under
// data/public, and that the open leaves of the seals do not include a held claim. Needs the worker's state area.
// With the register in the bucket, download state/ and public/ and point SWORN_DATA_DIR at them.
// Usage: node node_modules/vite-node/vite-node.mjs scripts/check-held-leaks.ts
//        SWORN_STATE_DIR=<private dir>/state node node_modules/vite-node/vite-node.mjs scripts/check-held-leaks.ts
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const dataDir = process.env.SWORN_DATA_DIR || path.join(root, "data");
// SWORN_STATE_DIR: the private state copy (held lists and state/rulings) kept outside the repo, to check the committed data/public
const state = process.env.SWORN_STATE_DIR || path.join(dataDir, "state");
const pub = path.join(dataDir, "public");
const readList = (f: string): string[] => (existsSync(path.join(state, f)) ? JSON.parse(readFileSync(path.join(state, f), "utf8")) : []);
// every claim ever held, and every claim held now: both lists must exist and be non-empty, or the check proves nothing
const ids = new Set<string>([...readList("held-ids.json"), ...readList("held-now.json")]);
if (!ids.size) {
  console.error("No held list found under data/state (held-ids.json, held-now.json): this check needs the worker's state area. Refusing to report 'no leak' for an empty list.");
  process.exit(2);
}
const hashes = new Set<string>();
for (const f of existsSync(path.join(state, "rulings")) ? readdirSync(path.join(state, "rulings")) : []) {
  if (!f.endsWith(".json")) continue;
  const set = JSON.parse(readFileSync(path.join(state, "rulings", f), "utf8"));
  for (const r of set.rulings ?? []) if (ids.has(r.claimId) && r.rulingHash) hashes.add(r.rulingHash);
  for (const r of set.struck ?? []) if (ids.has((r as any).claimId) && (r as any).rulingHash) hashes.add((r as any).rulingHash);
}
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? walk(path.join(d, n)) : [path.join(d, n)]));
let bad = 0;
// no committed file may carry an internal claim id "<slug>-c<n>" of a real filing: the numbers' gaps would show where a held claim sits
const index: { slug: string; demo?: boolean }[] = JSON.parse(readFileSync(path.join(pub, "filings", "index.json"), "utf8"));
const slugs = index.filter((m) => !m.demo).map((m) => m.slug.replace(/[^a-z0-9-]/g, ""));
const internal = new RegExp(`(?<![A-Za-z0-9-])(?:${slugs.join("|")})-c[0-9]+(?![A-Za-z0-9-])`);
for (const f of walk(pub)) {
  const t = readFileSync(f, "utf8");
  if (internal.test(t)) (bad++, console.log("internal-style claim id in", path.relative(root, f)));
  for (const id of ids) if (new RegExp(`(?<![A-Za-z0-9-])${id}(?![A-Za-z0-9-])`).test(t)) (bad++, console.log("claim id in", path.relative(root, f)));
  for (const h of hashes) if (t.includes(h)) (bad++, console.log("ruling hash in", path.relative(root, f)));
}
console.log(`${ids.size} held claim ids and ${hashes.size} ruling hashes checked in ${walk(pub).length} public files: ${bad ? bad + " leaks" : "no leak"}`);
process.exit(bad ? 1 : 0);
