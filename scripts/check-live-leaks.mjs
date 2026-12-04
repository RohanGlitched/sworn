// Fetches every public route and filing page of a Sworn deployment and fails if anything names a claim that is
// held for hand-check. The list of held ids, their ruling hashes and a snippet of each claim's quote is private
// (the worker's state area); give it as a JSON file, never commit it:
//   { "current": ["x-c1", ...], "hashes": ["<64 hex>", ...], "texts": ["first 80 chars of a held quote", ...] }
// Make it from the state bucket with the worker's tools (state/held-ids.json, state/rulings, public/claims).
// Usage: node scripts/check-live-leaks.mjs --held ../held.json [--base https://sworn-three.vercel.app]
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = (arg("--base", "https://sworn-three.vercel.app")).replace(/\/$/, "");
const held = JSON.parse(readFileSync(arg("--held", "held.json"), "utf8"));
const ids = held.current ?? held.ids ?? [];
const hashes = held.hashes ?? [];
const texts = (held.texts ?? []).map((t) => t.replace(/\s+/g, " ").trim().slice(0, 60)).filter((t) => t.length > 20);
const sha = (s) => createHash("sha256").update(s).digest("hex");
const norm = (s) => s.replace(/&quot;|&#x27;|&amp;/g, " ").replace(/<[^>]+>/g, " ").replace(/\u[0-9a-f]{4}|\\"/g, " ").replace(/\s+/g, " ");

let bad = 0, scanned = 0;
const textHits = new Map();
const fail = (where, what) => { bad++; console.log(`LEAK ${where}: ${what}`); };
const idRe = ids.length ? new RegExp(`(?<![A-Za-z0-9-])(?:${ids.join("|")})(?![A-Za-z0-9-])`) : null;
const hexRe = (h) => new RegExp(`(?<![0-9a-f])${h}`, "i");
const prefixes = [...new Set(hashes.map((h) => h.slice(0, 8)))];

// Internal claim ids ("<slug>-c<number>") must not appear at all: their numbering shows which claim is held. Slugs come from /api/rulings.
let internalRe = null;
function scan(where, body) {
  scanned++;
  const im = internalRe?.exec(body);
  if (im) fail(where, `internal-style claim id ${im[0]} (public ids carry no number)`);
  const m = idRe?.exec(body);
  if (m) fail(where, `held claim id ${m[0]}`);
  // an on-chain notice or withdrawal memo (sworn:v1:notice:<id>:<hash>) carries the ruling hash and cannot be changed: accepted
  const bodyNoMemo = body.replace(/sworn:v1:(?:notice|withdraw):[A-Za-z0-9-]+:[0-9a-f]{64}/g, "sworn:v1:memo");
  for (const h of hashes) if (bodyNoMemo.includes(h)) fail(where, `held ruling hash ${h.slice(0, 12)}…`);
  for (const p of prefixes) if (hexRe(p).test(bodyNoMemo)) fail(where, `held hash prefix ${p}`);
  const n = norm(body);
  // A held claim's words are also the filing's own public words (the filing text, a struck duplicate, an exhibit excerpt), so a match is
  // reported, not failed: what must not appear is the claim as a claim (its id, its ruling, its hash), checked above.
  for (const t of texts) if (n.includes(t)) textHits.set(t, (textHits.get(t) ?? 0) + 1);
}
async function get(p, init) {
  const r = await fetch(BASE + p, { ...init, headers: { "user-agent": "sworn-leak-check", ...(init?.headers ?? {}) } });
  const t = await r.text();
  if (!r.ok && r.status !== 404) console.log(`note ${p}: HTTP ${r.status}`);
  scan(p, t);
  return t;
}
const json = (t) => { try { return JSON.parse(t); } catch { return null; } };

// seal
const seal = json(await get("/api/seal"));
if (seal) {
  const open = seal.leaves.filter((l) => !l.held);
  const heldLeaves = seal.leaves.filter((l) => l.held);
  for (const l of heldLeaves) if (Object.keys(l).sort().join() !== "held,leaf") fail("/api/seal", "a held leaf carries more than { leaf, held }");
  if (seal.leaves.length && !seal.leavesWithheld) {
    const nodes = seal.leaves.map((l) => (l.held ? l.leaf : sha("leaf:" + l.rulingHash)));
    if (nodes.some((n, i) => i && nodes[i - 1] > n)) fail("/api/seal", "leaves are not ordered by leaf hash: position could place a held claim");
  }
  console.log(`seal ${seal.id}: ${seal.leaves.length} leaves, ${heldLeaves.length} held as hash only, ${open.length} open, leavesWithheld=${!!seal.leavesWithheld}; expected held now ${ids.length}`);
  if (!seal.leavesWithheld && heldLeaves.length < ids.length) fail("/api/seal", `only ${heldLeaves.length} held leaves for ${ids.length} held claims (the seal predates the gate)`);
}

// rulings per filing, everything else
const list = json(await get("/api/rulings"));
const rows = list?.filings ?? list?.rows ?? list ?? [];
const slugs = (Array.isArray(rows) ? rows : []).map((r) => r.slug ?? r.meta?.slug).filter(Boolean);
const mints = (Array.isArray(rows) ? rows : []).map((r) => r.mint ?? r.meta?.mint).filter(Boolean);
console.log(`${slugs.length} filings`);
internalRe = slugs.length ? new RegExp(`(?<![A-Za-z0-9-])(?:${slugs.join("|")})-c[0-9]+(?![A-Za-z0-9-])`) : null;
for (const s of slugs) {
  const r = json(await get(`/api/rulings/${s}`));
  if (r) for (const x of r.rulings ?? []) if (x.verdict === "under_review") fail(`/api/rulings/${s}`, "a held row is listed (only a count is allowed)");
  await get(`/filings/${s}`);
  await get(`/api/bench/${s}`);
}
for (const m of mints) await get(`/api/check/${m}`);
for (const p of ["/api/notices", "/api/hero", "/api/eval", "/api/health", "/api/heartbeat", "/api/declared-wallets", "/api/coingecko-discrepancies", "/", "/register", "/agent", "/accuracy", "/docs", "/about", "/demo", "/pricing", "/notices"]) await get(p);
const ns = json(await get("/api/notices"));
for (const n of Array.isArray(ns) ? ns : ns?.notices ?? []) await get(`/notices/${n.id}`);
// MCP: every read tool
const rpc = (name, args) => get("/api/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) });
await get("/api/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
for (const m of mints) await rpc("check_token", { mint: m });
for (const s of slugs) await rpc("list_notices", { slug: s });
await rpc("get_seal", {});
for (const id of ids) {
  await rpc("get_ruling", { claimId: id }); // a held claim must not answer to its real id
  await rpc("get_seal", { claimId: id });
}
if (textHits.size) console.log(`note: ${textHits.size} of ${texts.length} held-claim quotes appear as filing text (public words of the filing itself; no id, ruling or hash ties them to a held claim)`);
console.log(`${scanned} responses scanned for ${ids.length} held ids, ${hashes.length} hashes, ${texts.length} text snippets: ${bad ? bad + " LEAKS" : "no leak"}`);
process.exit(bad ? 1 : 0);
