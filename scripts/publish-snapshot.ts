// The committed register snapshot (data/public) is the public form of the bucket's public area, and nothing else:
// held claims left out, every internal claim id ("<slug>-c<n>", whose gaps would show where a held claim sits) replaced by
// its public id, the same transform the site applies when it serves the bucket (lib/core/pubids.ts).
//
//   gcloud storage rsync -r gs://sworn-register-1948/public data/public     # the raw bucket copy
//   gcloud storage cp gs://sworn-register-1948/state/held-now.json gs://sworn-register-1948/state/public-id-salt.json <private dir>
//   node node_modules/vite-node/vite-node.mjs scripts/publish-snapshot.ts --held <private dir>/held-now.json --salt <private dir>/public-id-salt.json
//
// The held list and the salt are private and never committed. The worker reads its own data from the store (state/ and the
// bucket), never from data/public, so this snapshot is output only: do not run scripts/sync-gcs.ts on it.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { makePublicIds } from "../lib/core/pubids";

const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : null;
};
const heldFile = arg("--held");
const saltFile = arg("--salt");
if (!heldFile || !saltFile) {
  console.error("usage: publish-snapshot.ts --held <held-now.json> --salt <public-id-salt.json>");
  process.exit(2);
}
const ids = new Set<string>(JSON.parse(readFileSync(heldFile, "utf8")));
const salt: string = JSON.parse(readFileSync(saltFile, "utf8")).salt;
if (!ids.size || !salt) {
  console.error("empty held list or salt: refusing to write a snapshot");
  process.exit(2);
}
const pubDir = path.join(process.cwd(), "data", "public");
const index: { slug: string; demo?: boolean }[] = JSON.parse(readFileSync(path.join(pubDir, "filings", "index.json"), "utf8"));
const P = makePublicIds(salt, index.filter((m) => !m.demo).map((m) => m.slug));
const re = new RegExp(`(?<![A-Za-z0-9-])(?:${[...ids].join("|")})(?![A-Za-z0-9-])`, "g");
const walkHeld = (v: any): any => (typeof v === "string" ? v.replace(re, "a claim held for hand check") : Array.isArray(v) ? v.map(walkHeld) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walkHeld(x)])) : v);
const files = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(path.join(d, n)).isDirectory() ? files(path.join(d, n)) : [path.join(d, n)]));
const CRLF = "\r\n";
const LF = "\n";

let changed = 0;
for (const f of files(pubDir)) {
  if (!/\.(json|jsonl|md|txt)$/.test(f)) continue;
  const before = readFileSync(f, "utf8");
  const crlf = before.includes(CRLF); // keep each file's own line endings and indentation: a small diff
  let out: string;
  if (f.endsWith(".jsonl")) {
    out = before
      .split(/\r?\n/)
      .map((l) => {
        if (!l.trim()) return l;
        try {
          const d = JSON.parse(l);
          const n = P.publicize(walkHeld(d));
          return JSON.stringify(n) === JSON.stringify(d) ? l : JSON.stringify(n);
        } catch {
          return P.publicize(l);
        }
      })
      .join(crlf ? CRLF : LF);
  } else if (f.endsWith(".json")) {
    let d = JSON.parse(before);
    if (path.dirname(f).endsWith(path.join("public", "claims"))) d = { ...d, kept: (d.kept ?? []).filter((c: any) => !ids.has(c.id)), struck: (d.struck ?? []).filter((c: any) => !ids.has(c.id)) };
    const n = P.publicize(walkHeld(d));
    if (JSON.stringify(n) === JSON.stringify(JSON.parse(before))) continue; // nothing to change: leave the file byte for byte
    const indent = /^[\[{]\r?\n( +)/.exec(before)?.[1].length ?? 0;
    out = JSON.stringify(n, null, indent || undefined) + (before.endsWith(LF) ? LF : "");
    if (crlf) out = out.replace(/\n/g, CRLF);
  } else out = P.publicize(before);
  if (out !== before) (writeFileSync(f, out), changed++);
}
console.log(`${changed} snapshot files rewritten to public ids, ${ids.size} held claims left out`);
