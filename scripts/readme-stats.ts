// Writes every number in README.md from the live site's APIs (and the test runner), into marked
// blocks: <!--stats:NAME--> ... <!--/stats:NAME-->. Nothing in a block is typed by hand.
//   npx tsx scripts/readme-stats.ts            # reads https://sworn-three.vercel.app, rewrites README.md
//   SITE=http://localhost:3101 npx tsx scripts/readme-stats.ts
//   npx tsx scripts/readme-stats.ts --check    # exits 1 when README.md differs from what the live data says
// Sworn's own demonstration filing (EXHBT, devnet) is never counted: the register API does not list it.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const SITE = (process.env.SITE || "https://sworn-three.vercel.app").replace(/\/$/, "");
const README = path.join(process.cwd(), "README.md");

async function get<T = any>(p: string): Promise<T> {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(SITE + p, { headers: { accept: "application/json" } });
    if (r.ok) return (await r.json()) as T;
    await new Promise((x) => setTimeout(x, 1500 * (i + 1)));
  }
  throw new Error(`could not read ${SITE}${p}`);
}

const n = (x: number) => x.toLocaleString("en-US");
const VERDICTS: [string, string][] = [
  ["holds", "Holds"],
  ["changed", "Changed since filing"],
  ["differs", "Differs"],
  ["breached", "Breached"],
  ["doesnt_add_up", "Doesn't add up"],
  ["cant_check", "Can't check"],
  ["under_review", "Held for hand-check or under review (withheld)"],
];

function testCount(): { passed: number; total: number; files: number } {
  const require = createRequire(import.meta.url);
  const vitest = path.join(path.dirname(require.resolve("vitest/package.json")), "vitest.mjs");
  let out = "";
  try {
    out = execFileSync(process.execPath, [vitest, "run", "--reporter=json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  } catch (e: any) {
    out = e.stdout?.toString() ?? "";
  }
  const j = JSON.parse(out.slice(out.indexOf("{")));
  return { passed: j.numPassedTests, total: j.numTotalTests, files: j.testResults.length };
}

async function main() {
  const idx = await get("/api/rulings");
  const slugs: string[] = idx.filings.map((f: any) => f.slug);
  const sets: any[] = [];
  for (let i = 0; i < slugs.length; i += 6) sets.push(...(await Promise.all(slugs.slice(i, i + 6).map((s) => get(`/api/rulings/${s}`)))));
  const rulings = sets.flatMap((s) => s.rulings as any[]);
  const by: Record<string, number> = {};
  for (const r of rulings) by[r.verdict] = (by[r.verdict] ?? 0) + 1;
  const total = rulings.length;
  const withheld = by.under_review ?? 0;
  const publicRows = rulings.filter((r) => r.verdict !== "under_review");
  const identity = publicRows.filter((r) => r.verdict === "holds" && /^T-00[123]$/.test(r.rule)).length;
  const withRoot = publicRows.filter((r) => !!r.evidenceRoot).length;
  const cgIn = publicRows.filter((r) => (r.decidedBy ?? []).includes("coingecko")).length;
  const cgAlone = publicRows.filter((r) => (r.decidedBy ?? []).length === 1 && r.decidedBy[0] === "coingecko").length;

  const nt = (await get("/api/notices")).notices as any[];
  const real = nt.filter((x) => !String(x.id).startsWith("D-"));
  const demoN = nt.filter((x) => String(x.id).startsWith("D-")).length;
  const reviewing = real.filter((x) => x.status === "under_review" || x.status === "open").length;
  const withdrawn = real.filter((x) => x.status === "withdrawn").length;

  const seal = await get("/api/seal");
  const dw = await get("/api/declared-wallets");
  const ds = await get("/api/demo/status");
  const lat = ds.latency;
  const wallets = (dw.rows ?? []).reduce((s: number, r: any) => s + (r.declared?.length ?? 0), 0);
  const t = testCount();
  const sec = (ms: number) => (ms / 1000).toFixed(2) + " s";

  const rows = VERDICTS.filter(([k]) => (by[k] ?? 0) > 0)
    .map(([k, label]) => `| ${label} | ${n(by[k])} |`)
    .join("\n");

  const blocks: Record<string, string> = {
    badges: `<img alt="Filings" src="https://img.shields.io/badge/Solana%20filings-${slugs.length}-1a2233">\n  <img alt="Seals" src="https://img.shields.io/badge/seals-Solana%20devnet-b3142e">\n  <img alt="Data" src="https://img.shields.io/badge/data-Coingecko%20Pro%20API-f2c230">\n  <img alt="Tests" src="https://img.shields.io/badge/tests-${t.passed}%20passing-1e3fae">`,
    tests: `${n(t.passed)} of ${n(t.total)} unit tests pass, in ${t.files} files`,
    register: `The register holds **${n(total)} rulings over ${slugs.length} filings** (Sworn's own demonstration filing is not counted). ${n(withheld)} ${withheld === 1 ? "is" : "are"} withheld ("under review" or "held for hand-check") until a person has checked ${withheld === 1 ? "it" : "them"} and the issuer has had 48 hours' notice; the other ${n(publicRows.length)} are public:\n\n| Verdict | Rulings |\n|---|---|\n${rows}\n\nOf the ${n(by.holds ?? 0)} Holds, ${n(identity)} are identity checks (the mint is the token, a deployed program) and ${n((by.holds ?? 0) - identity)} are substantive; a filing's page counts them apart.`,
    sources: `Coingecko data is one of the sources behind ${n(cgIn)} of the ${n(publicRows.length)} public rulings (it decides ${n(cgAlone)} alone); the others rest on the chain or on the filing's own numbers, and ${n(by.cant_check ?? 0)} are Can't check.`,
    evidence: `${n(withRoot)} of the ${n(publicRows.length)} public rulings carry an evidence root: a Merkle root over the hashes of the exhibits the ruling rests on, inside the sealed ruling hash. \`npx tsx scripts/verify-attestation.ts\` recomputes it. Rulings made before the root was added carry the ruling hash only; they are re-ruled hour by hour and gain one as they are.`,
    notices: `Notices: ${n(reviewing)} about real issuers ${reviewing === 1 ? "is" : "are"} under review (only the number and filing are public), ${n(withdrawn)} ${withdrawn === 1 ? "was" : "were"} withdrawn before any hand check (their text stays private; the withdrawal is sealed), and ${n(demoN)} are demonstration notices (D-series, on Sworn's own devnet token).`,
    seal: `The latest seal is ${seal.id}: ${n(seal.count)} leaves, root \`${String(seal.root).slice(0, 16)}…\`, devnet transaction \`${String(seal.tx ?? "").slice(0, 12)}…\`.`,
    wallets: `Sworn publishes the declared wallets with balances at [\`/api/declared-wallets\`](${SITE}/api/declared-wallets): ${n(dw.coverage?.filings ?? 0)} of ${slugs.length} filings declare wallets, ${n(wallets)} wallets in all. Coingecko publishes a supply breakdown with wallets for ${n(dw.coverage?.withCgBreakdown ?? 0)} of them, and the filing page compares that breakdown with the declared wallets.`,
    demo: `Measured on the worker VM over ${n(lat.runs)} staged breaches, from the breach transaction's confirmation (commitment confirmed, as the sender saw it). These are the figures \`/api/demo/status\` shows now, and they include operator bench runs as well as runs started from the site; the split is on [/demo](${SITE}/demo).\n\n| Step | Median | 90th pct | Slowest |\n|---|---|---|---|\n| Watcher sees the token account change | ${sec(lat.detect.median)} | ${sec(lat.detect.p90)} | ${sec(lat.detect.max)} |\n| (the same, counted from sending the transaction) | ${sec(lat.detectFromSend.median)} | ${sec(lat.detectFromSend.p90)} | ${sec(lat.detectFromSend.max)} |\n| W-202 rules Breached and the notice is filed | ${sec(lat.notice.median)} | ${sec(lat.notice.p90)} | ${sec(lat.notice.max)} |\n| The notice's memo confirms on devnet | ${sec(lat.seal.median)} | ${sec(lat.seal.p90)} | ${sec(lat.seal.max)} |\n| Watcher sees the cure | ${sec(lat.cureDetect.median)} | ${sec(lat.cureDetect.p90)} | ${sec(lat.cureDetect.max)} |`,
    asof: `_Numbers in this README were generated by \`scripts/readme-stats.ts\` from ${SITE.replace(/^https?:\/\//, "")} on ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC._`,
  };

  let md = readFileSync(README, "utf8");
  const before = md;
  for (const [name, body] of Object.entries(blocks)) {
    const re = new RegExp(`(<!--stats:${name}-->)[\\s\\S]*?(<!--/stats:${name}-->)`);
    if (!re.test(md)) throw new Error(`README.md has no <!--stats:${name}--> block`);
    md = md.replace(re, (_m, a, b) => `${a}\n${body}\n${b}`);
  }
  if (process.argv.includes("--check")) {
    // the generated-at line always differs; compare without it
    const strip = (s: string) => s.replace(/<!--stats:asof-->[\s\S]*?<!--\/stats:asof-->/, "");
    if (strip(md) !== strip(before)) {
      console.error("README.md is out of date with the live data; run npx tsx scripts/readme-stats.ts");
      process.exit(1);
    }
    return;
  }
  writeFileSync(README, md);
  console.log("README.md updated:", { total, withheld, publicRows: publicRows.length, by, identity, withRoot, cgIn, cgAlone, reviewing, withdrawn, demoN, tests: t, seal: seal.id, wallets });
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
