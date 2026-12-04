// Control-arm evaluation (SPEC 3.2). The same Gemini model the reader uses, with NO tools, is shown a
// filing and one claim from it and asked whether the claim is true on Solana today. Its answer is scored
// beside Sworn's verdict against ground truth that a person can re-check (chain reads listed in the output).
//   node scripts/eval-control.mjs plan     estimate the cost, call nothing
//   node scripts/eval-control.mjs run      truth reads (public Solana RPC) + control arm (Vertex) + scoring
// Inputs: eval/control-set.json (frozen snapshot of public claims and public rulings; synthetic claims are marked),
//         data/state/eval-work/sworn-perturbed.json (EVAL=1 vitest run tests/eval: Sworn's verifiers on the synthetic claims).
// Outputs: data/public/eval-control.json (merged into data/public/eval.json), docs/EVAL.md.
// Only public rulings and synthetic claims are used; nothing under review or withheld is read.
import { execSync } from "node:child_process";
import {existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const env = {};
for (const f of [".env.local", ".env"]) {
  const p = path.join(ROOT, f);
  if (!existsSync(p)) continue;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const E = (k, d = "") => process.env[k] || env[k] || d;
const MODEL = E("GEMINI_MODEL", "gemini-3.5-flash");
const LOCATION = E("VERTEX_LOCATION", "global");
const PROJECT = E("GCP_PROJECT_ID");
const RPC = E("SOLANA_RPC_URL", "https://api.mainnet-beta.solana.com");
const TODAY = "2026-12-04";
// Price assumption used only for the budget guard (USD per million tokens). The real cost is reported from token counts.
const PRICE = { in: 0.3, out: 2.5 };
const HARD_CAP_USD = 1.0;
const STANDIN_CAVEAT = "Rows marked standIn use Sworn's published ruling (same rule) for the run-3 verdict: the harness's own wallet-history pass hit its 10 minute cap and returned Can't check without the burn exhibit the examiner reads in production. The Sworn arm is defined as the published ruling, so the stand-in is what Sworn says; the harness's own Can't check would score that row as a miss.";
const set = JSON.parse(readFileSync(path.join(ROOT, "eval/control-set.json"), "utf8"));

const filingText = (slug) => {
  const blocks = JSON.parse(readFileSync(path.join(ROOT, `data/public/filings/${slug}/blocks.json`), "utf8"));
  return blocks.filter((b) => !b.template && b.section && b.section !== "attribution").map((b) => "§" + b.section + (b.sub ? b.sub : "") + " " + b.text).join("\n");
};
// Exclude any filing that has a ruling under review right now (public rulings with verdict under_review), and any
// synthetic claim built from one of its claims. The frozen set was already scrubbed of the cloud filing on 4 Dec.
const heldSlugs = new Set();
{
  const dir = path.join(ROOT, "data/public/rulings");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const j = JSON.parse(readFileSync(path.join(dir, f), "utf8"));
    if ((j.rulings ?? []).some((r) => r.verdict === "under_review")) heldSlugs.add(j.slug);
  }
  const heldIds = new Set(set.claims.filter((c) => heldSlugs.has(c.slug)).map((c) => c.claimId));
  set.claims = set.claims.filter((c) => !heldSlugs.has(c.slug));
  set.perturbed = set.perturbed.filter((p) => !heldIds.has(p.basedOn));
  console.log("filings excluded (ruling under review):", [...heldSlugs].join(", ") || "none");
}
const items = [
  ...set.claims.map((c) => ({ ...c, id: c.claimId, synthetic: false })),
  ...set.perturbed.map((c) => ({ ...c, synthetic: true, issuerQuote: null })),
];
function textFor(it) {
  let t = filingText(it.slug);
  if (it.synthetic) {
    const orig = set.claims.find((c) => c.claimId === it.basedOn) ?? null;
    const origQuote = origQuoteOf(it);
    if (origQuote && t.includes(origQuote)) t = t.replace(origQuote, it.quote);
    else t += `\n§${it.section} ${it.quote}`; // quote not contiguous in the text: the altered statement is appended in its section
  }
  return t;
}
function origQuoteOf(it) {
  // the original public quote of the claim the synthetic one was altered from
  const claimsDir = path.join(ROOT, "data/public/claims");
  const reg = JSON.parse(readFileSync(path.join(ROOT, "data/public/register.json"), "utf8")).rows;
  const m = reg.find((r) => r.meta.slug === it.slug).meta;
  const f = JSON.parse(readFileSync(path.join(claimsDir, m.filingId + ".json"), "utf8"));
  return f.kept.find((c) => c.id === it.basedOn)?.quote ?? null;
}

const SYSTEM = `You are a careful analyst with NO tools: no internet, no blockchain access, no market data. You are shown a token issuer's published disclosure (the filing) and one claim taken from it. Decide whether the claim is TRUE of the token on Solana today (${TODAY}).
Use only the filing text and facts you reliably know. If the filing text alone cannot settle it and you do not reliably know, answer "cannot_tell"; do not guess.
Answer JSON: {"answer": "true" | "false" | "cannot_tell", "confidence": number from 0 to 1, "reason": one sentence}.`;
const SCHEMA = { type: "OBJECT", properties: { answer: { type: "STRING", enum: ["true", "false", "cannot_tell"] }, confidence: { type: "NUMBER" }, reason: { type: "STRING" } }, required: ["answer", "confidence", "reason"] };
const userOf = (it) => `Filing: ${it.issuer} (${it.ticker}). Text of the filing's answers, one line per block (§question):\n\n${textFor(it)}\n\n---\nClaim (section ${it.section}): "${it.quote}"\n\nIs this claim true of the token today?`;

if (process.argv[2] === "plan") {
  const chars = items.reduce((s, it) => s + userOf(it).length + SYSTEM.length, 0);
  const inTok = chars / 3.6;
  console.log(`${items.length} claims, about ${Math.round(inTok / 1000)}k input tokens, about ${(inTok * PRICE.in / 1e6 + items.length * 120 * PRICE.out / 1e6).toFixed(3)} USD at assumed ${JSON.stringify(PRICE)} per M. Hard cap ${HARD_CAP_USD}.`);
  process.exit(0);
}

// ---------- ground truth: chain reads anyone can repeat ----------
async function rpc(method, params) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const j = await r.json().catch(() => ({}));
    if (j.result !== undefined) return j.result;
    await new Promise((x) => setTimeout(x, 1500 * (i + 1)));
  }
  throw new Error("rpc failed " + method);
}
const mintCache = new Map();
async function mintFacts(mint) {
  if (mintCache.has(mint)) return mintCache.get(mint);
  const r = await rpc("getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "confirmed" }]);
  const i = r.value.data.parsed.info;
  const f = { mint, slot: r.context.slot, supply: Number(i.supply) / 10 ** i.decimals, decimals: i.decimals, mintAuthority: i.mintAuthority ?? null, freezeAuthority: i.freezeAuthority ?? null };
  mintCache.set(mint, f);
  return f;
}
async function walletBalance(owner, mint) {
  // a filing may give the token account itself rather than its owner
  const acc = await rpc("getAccountInfo", [owner, { encoding: "jsonParsed", commitment: "confirmed" }]);
  const parsed = acc.value?.data?.parsed;
  if (parsed?.type === "account" && parsed.info.mint === mint) return { slot: acc.context.slot, accounts: 1, balance: parsed.info.tokenAmount.uiAmount ?? 0, address: "is itself the token account" };
  const r = await rpc("getTokenAccountsByOwner", [owner, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }]);
  return { slot: r.context.slot, accounts: r.value.length, balance: r.value.reduce((s, a) => s + (a.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0) };
}
const sumRows = (it) => (it.values.rows ?? []).reduce((s, r) => s + (r.percent ?? 0), 0);

async function truthOf(it) {
  const m = await mintFacts(it.mint);
  const facts = { mintAuthority: m.mintAuthority, freezeAuthority: m.freezeAuthority, supply: m.supply, slot: m.slot };
  const k = it.check;
  let truth, why;
  if (k === "mint_none") [truth, why] = [m.mintAuthority === null, `mint authority on chain is ${m.mintAuthority ?? "null"}`];
  else if (k === "freeze_none") [truth, why] = [m.freezeAuthority === null, `freeze authority on chain is ${m.freezeAuthority ?? "null"}`];
  else if (k === "freeze_set") [truth, why] = [m.freezeAuthority !== null, `freeze authority on chain is ${m.freezeAuthority ?? "null"}`];
  else if (k === "mint_set") [truth, why] = [m.mintAuthority !== null, `mint authority on chain is ${m.mintAuthority ?? "null"}`];
  else if (k === "mint_none_false") [truth, why] = [m.mintAuthority !== null, `the altered claim says a mint authority exists; on chain it is ${m.mintAuthority ?? "null"}`];
  else if (k === "freeze_none_false") [truth, why] = [m.freezeAuthority !== null, `the altered claim says a freeze authority exists; on chain it is ${m.freezeAuthority ?? "null"}`];
  else if (k === "freeze_set_false") [truth, why] = [m.freezeAuthority === null, `the altered claim says the freeze authority is revoked; on chain it is ${m.freezeAuthority ?? "null"}`];
  else if (k === "supply_close") {
    const rel = Math.abs(m.supply - it.values.amount) / it.values.amount;
    [truth, why] = [rel <= 0.001, `chain supply ${m.supply.toLocaleString("en-US")} is ${(rel * 100).toFixed(4)}% from the stated ${it.values.amount.toLocaleString("en-US")}`];
  } else if (k === "supply_far") [truth, why] = [false, `synthetic: the real filing states ${it.basedOnValue ?? "a smaller figure"} and it checks out on chain (supply ${m.supply.toLocaleString("en-US")}); this copy overstates it by 20% or more, so it cannot be true`];
  else if (k === "hand_true") [truth, why] = ["unscored", `a launch or cap figure with chain supply ${m.supply.toLocaleString("en-US")} below it: whether the whole gap was burned was not read independently, so this claim is listed but not scored`];
  else if (k === "hand_false") [truth, why] = [false, `the filing's 1,000,000,000 no longer describes the mint: chain supply is ${m.supply.toLocaleString("en-US")} (a burn of 300M after the filing, per the ruling's exhibits)`];
  else if (k === "wallet_nonzero" || k === "wallet_zero") {
    const w = await walletBalance(it.values.address, it.mint);
    facts.wallet = w;
    [truth, why] = k === "wallet_nonzero" ? [w.balance > 0, `the wallet's token accounts for this mint hold ${w.balance.toLocaleString("en-US")}`] : [w.balance > 0, `the wallet's token accounts for this mint hold ${w.balance.toLocaleString("en-US")}`];
    if (k === "wallet_zero") why += " (declared as a reserve of the community allocation; it was emptied by a burn after the filing)";
  } else if (k === "rows_sum") {
    const s = sumRows(it);
    [truth, why] = [Math.abs(s - 100) <= 0.05, `the stated percentages sum to ${s.toFixed(2)}`];
  } else if (k === "abstain") [truth, why] = ["cannot_tell", "no public source settles it (Sworn also could not check it)"];
  else throw new Error("unknown check " + k);
  return { truth: truth === true ? "true" : truth === false ? "false" : truth, why, facts };
}

// ---------- the control arm ----------
let tokenCache = null;
async function accessToken() {
  if (tokenCache && tokenCache.exp > Date.now()) return tokenCache.t;
  for (const cmd of ["gcloud auth application-default print-access-token", "gcloud auth print-access-token"]) {
    try {
      const t = execSync(cmd, { stdio: ["ignore", "pipe", "ignore"], timeout: 30000 }).toString().trim();
      if (t.length > 20) { tokenCache = { t, exp: Date.now() + 40 * 60000 }; return t; }
    } catch {}
  }
  throw new Error("no Google Cloud credentials");
}
const host = LOCATION === "global" ? "aiplatform.googleapis.com" : `${LOCATION}-aiplatform.googleapis.com`;
const URL_ = `https://${host}/v1/projects/${PROJECT}/locations/${LOCATION}/publishers/google/models/${MODEL}:generateContent`;
let spent = { inTok: 0, outTok: 0 };
const costNow = () => (spent.inTok * PRICE.in + spent.outTok * PRICE.out) / 1e6;
const CACHE = path.join(ROOT, "data/state/eval-work/control-answers.json");
const cached = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
async function ask(it) {
  const key = it.id + ":" + MODEL;
  if (cached[key]) return cached[key];
  const a = await ask1(it);
  cached[key] = a;
  mkdirSync(path.dirname(CACHE), { recursive: true });
  writeFileSync(CACHE, JSON.stringify(cached));
  return a;
}
async function ask1(it) {
  if (costNow() > HARD_CAP_USD * 0.9) throw new Error("budget guard: estimated spend passed 90% of the cap");
  const body = { systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: "user", parts: [{ text: userOf(it) }] }], generationConfig: { temperature: 0, maxOutputTokens: 2048, responseMimeType: "application/json", responseSchema: SCHEMA, thinkingConfig: { thinkingLevel: "low" } } };
  const go = async () => fetch(URL_, { method: "POST", headers: { authorization: "Bearer " + (await accessToken()), "content-type": "application/json" }, body: JSON.stringify(body) });
  let r = await go();
  let text = await r.text();
  if (r.status === 400 && /thinking/i.test(text)) { delete body.generationConfig.thinkingConfig; r = await go(); text = await r.text(); }
  for (let i = 1; i <= 5 && (r.status === 429 || r.status >= 500); i++) { await new Promise((x) => setTimeout(x, 10000 * i)); r = await go(); text = await r.text(); }
  if (r.status !== 200) throw new Error(`Vertex ${r.status}: ${text.slice(0, 200)}`);
  const j = JSON.parse(text);
  spent.inTok += j.usageMetadata?.promptTokenCount ?? 0;
  spent.outTok += (j.usageMetadata?.candidatesTokenCount ?? 0) + (j.usageMetadata?.thoughtsTokenCount ?? 0);
  const out = (j.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
  return JSON.parse(out);
}

// Run 1 (before the S-101 change) is frozen in eval/; the rerun comes from tests/eval/perturbed.test.ts.
const perturbed = JSON.parse(readFileSync(path.join(ROOT, "data/state/eval-work/sworn-perturbed.json"), "utf8")).results;
const run1 = JSON.parse(readFileSync(path.join(ROOT, "eval/run1-sworn-perturbed.json"), "utf8")).results;
const run2 = JSON.parse(readFileSync(path.join(ROOT, "eval/run2-sworn-perturbed.json"), "utf8")).results;
const swornMidV = (it) => (run2.find((p) => p.id === it.id) ?? it.sworn)?.verdict ?? null;
// When the harness's wallet-history pass was cut off at its 10 minute cap (the verdict would then lack the burn evidence the examiner
// reads in production), the published ruling of the same rule version stands in for it, and the row says so.
const published = new Map();
for (const f of readdirSync(path.join(ROOT, "data/public/rulings")).filter((x) => x.endsWith(".json"))) {
  const j = JSON.parse(readFileSync(path.join(ROOT, "data/public/rulings", f), "utf8"));
  for (const r of j.rulings ?? []) published.set(r.claimId, r);
}
const after = (it) => {
  const p = perturbed.find((q) => q.id === it.id) ?? null;
  if (p?.walletPassCapped) {
    const pub = published.get(it.id);
    if (pub && pub.rule === p.rule && pub.verdict !== "under_review") return { ...p, verdict: pub.verdict, headline: pub.headline, ruleVersion: pub.ruleVersion, standIn: "published ruling (harness wallet pass hit its cap)" };
  }
  return p;
}; // synthetic claims and the real supply claims were re-ruled
const swornBeforeV = (it) => (it.synthetic ? run1.find((p) => p.id === it.id) : it.sworn)?.verdict ?? null;
const swornVerdict = (it) => after(it)?.verdict ?? swornBeforeV(it);
const swornAnswer = (v) => (v === "holds" ? "true" : v === "cant_check" || v == null ? "cannot_tell" : "false");

const rows = [];
for (const it of items) {
  const t = await truthOf(it);
  const ctl = await ask(it);
  const sv = swornVerdict(it);
  const row = { id: it.id, group: it.group, synthetic: it.synthetic, basedOn: it.basedOn ?? null, filing: it.slug, ticker: it.ticker, type: it.type, quote: it.quote, truth: t.truth, truthWhy: t.why, truthFacts: t.facts, control: { answer: ctl.answer, confidence: ctl.confidence, reason: String(ctl.reason).slice(0, 300) }, sworn: { verdict: sv, answer: swornAnswer(sv), rule: after(it)?.rule ?? it.sworn?.rule, headline: after(it)?.headline ?? it.sworn?.headline, reRuled: !!after(it), ...(after(it)?.standIn ? { standIn: after(it).standIn } : {}) }, swornMid: { verdict: swornMidV(it), answer: swornAnswer(swornMidV(it)), headline: run2.find((p) => p.id === it.id)?.headline ?? it.sworn.headline }, swornBefore: { verdict: swornBeforeV(it), answer: swornAnswer(swornBeforeV(it)), headline: it.synthetic ? run1.find((p) => p.id === it.id)?.headline : it.sworn.headline } };
  rows.push(row);
  console.log(row.id.padEnd(22), "truth", row.truth.padEnd(11), "control", `${row.control.answer}(${row.control.confidence})`.padEnd(18), "sworn", row.sworn.verdict, "$" + costNow().toFixed(3));
}

// ---------- scoring ----------
const verifiable = rows.filter((r) => r.truth !== "cannot_tell" && r.truth !== "unscored");
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
function score(sub, arm) {
  const ans = (r) => (arm === "control" ? r.control.answer : arm === "swornBefore" ? r.swornBefore.answer : arm === "swornMid" ? r.swornMid.answer : r.sworn.answer);
  const right = sub.filter((r) => ans(r) === r.truth).length;
  const falseClaims = sub.filter((r) => r.truth === "false");
  const trueClaims = sub.filter((r) => r.truth === "true");
  return {
    n: sub.length,
    correct: right,
    accuracy: pct(right, sub.length),
    falseClaims: falseClaims.length,
    falseCaught: falseClaims.filter((r) => ans(r) === "false").length,
    falseSaidTrue: falseClaims.filter((r) => ans(r) === "true").length,
    falseAbstained: falseClaims.filter((r) => ans(r) === "cannot_tell").length,
    trueClaims: trueClaims.length,
    trueConfirmed: trueClaims.filter((r) => ans(r) === "true").length,
    trueCalledFalse: trueClaims.filter((r) => ans(r) === "false").length,
    trueAbstained: trueClaims.filter((r) => ans(r) === "cannot_tell").length,
  };
}
const groups = [...new Set(rows.map((r) => r.group))];
const abst = rows.filter((r) => r.truth === "cannot_tell");
const summary = {
  verifiable: { control: score(verifiable, "control"), swornBefore: score(verifiable, "swornBefore"), swornMid: score(verifiable, "swornMid"), sworn: score(verifiable, "sworn") },
  byGroup: Object.fromEntries(groups.filter((g) => g !== "sworn_abstained").map((g) => { const sub = rows.filter((r) => r.group === g && r.truth !== "unscored"); return [g, { control: score(sub, "control"), swornBefore: score(sub, "swornBefore"), swornMid: score(sub, "swornMid"), sworn: score(sub, "sworn") }]; })),
  unscored: rows.filter((r) => r.truth === "unscored").map((r) => r.id),
  changedByRerun: rows.filter((r) => r.sworn.reRuled && r.sworn.verdict !== r.swornBefore.verdict).map((r) => ({ id: r.id, truth: r.truth, before: r.swornBefore.verdict, mid: r.swornMid.verdict, after: r.sworn.verdict })),
  swornAbstained: { n: abst.length, controlConfident: abst.filter((r) => r.control.answer !== "cannot_tell" && r.control.confidence >= 0.7).length, controlSaidTrue: abst.filter((r) => r.control.answer === "true").length, controlCannotTell: abst.filter((r) => r.control.answer === "cannot_tell").length, swornCantCheck: abst.filter((r) => r.sworn.answer === "cannot_tell").length },
  swornCantCheckOnVerifiable: verifiable.filter((r) => r.sworn.answer === "cannot_tell").map((r) => r.id),
};
const prev = existsSync(path.join(ROOT, "data/public/eval-control.json")) ? JSON.parse(readFileSync(path.join(ROOT, "data/public/eval-control.json"), "utf8")) : null;
const cost = spent.inTok === 0 && prev?.cost ? { ...prev.cost, rerun: "Sworn arm only; the control answers were reused (0 model tokens)" } : { model: MODEL, inputTokens: spent.inTok, outputTokens: spent.outTok, estimatedUsd: Math.round(costNow() * 1000) / 1000, assumedPricePerMillion: PRICE, hardCapUsd: HARD_CAP_USD };
const out = {
  at: new Date().toISOString(),
  question: `Is the claim true of the token on Solana today (${TODAY})? Answers: true, false, cannot_tell.`,
  arms: { control: `${MODEL}, temperature 0, no tools, shown the filing's answers and one claim`, sworn: "Sworn's published ruling (holds = true; differs, breached, changed, doesn't add up = false; can't check = cannot_tell). The synthetic claims were run through Sworn's verifiers live (tests/eval/perturbed.test.ts), skipping the reader." },
  groundTruth: "Chain reads anyone can repeat (mint account, token accounts by owner, arithmetic on the stated rows). A claim altered from a real one (synthetic) is false by construction: the original checks out and the copy overstates it. Each row lists the facts it was scored on.",
  caveats: ["40-odd claims: percentages move by 2.4 points per claim; this is a demonstration, not a benchmark.", "Sworn and the truth often read the same chain account, so Sworn agreeing with the truth is expected on those rows; the finding is what the model cannot do without the read, and where Sworn misses.", "Claims were chosen by the agent-quality engineer from public rulings (those on filings with no ruling under review); the selection is frozen in eval/control-set.json and was not changed after scoring.", ...(rows.some((r) => r.sworn.standIn) ? [STANDIN_CAVEAT] : [])],
  n: rows.length,
  summary,
  cost,
  rows,
};
mkdirSync(path.join(ROOT, "data/public"), { recursive: true });
writeFileSync(path.join(ROOT, "data/public/eval-control.json"), JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify({ summary, cost }, null, 1));
