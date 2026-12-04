// After copying the bucket's public area into data/public (gcloud storage rsync -r gs://<bucket>/public data/public),
// leave held claims out of the committed snapshot: the worker needs them in the bucket's claims files, the repo must not
// carry them. Removes a held claim's entry from data/public/claims/*.json and rewrites any held id named in a note.
// The held list is private (state/held-now.json): a JSON array of claim ids, given as a file.
//   node scripts/scrub-snapshot.mjs --held ../held-now.json
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const ids = new Set(JSON.parse(readFileSync(arg("--held") ?? "held-now.json", "utf8")));
const re = new RegExp(`(?<![A-Za-z0-9-])(?:${[...ids].join("|")})(?![A-Za-z0-9-])`, "g");
const walk = (v) => (typeof v === "string" ? v.replace(re, "a claim held for hand check") : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
const dir = path.join(process.cwd(), "data", "public", "claims");
let changed = 0;
for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
  const p = path.join(dir, f);
  const d = JSON.parse(readFileSync(p, "utf8"));
  const kept = (d.kept ?? []).filter((c) => !ids.has(c.id));
  const struck = (d.struck ?? []).filter((c) => !ids.has(c.id));
  if (kept.length === (d.kept ?? []).length && struck.length === (d.struck ?? []).length && !re.test(JSON.stringify(d))) continue;
  re.lastIndex = 0;
  writeFileSync(p, JSON.stringify(walk({ ...d, kept, struck }), null, 2) + "\n");
  changed++;
}
console.log(`${changed} claims files scrubbed of ${ids.size} held claims`);
