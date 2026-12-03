// Assembles data/public/eval.json and docs/EVAL.generated.md from the evaluation outputs:
//   data/public/eval/extraction.json (the reader's recall on hand labels), data/public/eval-control.json (control arm),
//   data/state/eval-work/injection-live.json (live prompt-injection run). Run after scripts/eval-control.mjs.
// docs/EVAL.md is the written report; this script produces the tables it quotes.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const rd = (f) => JSON.parse(readFileSync(path.join(ROOT, f), "utf8"));
const ctl = rd("data/public/eval-control.json");
const ext = existsSync(path.join(ROOT, "data/public/eval/extraction.json")) ? rd("data/public/eval/extraction.json") : null;
const inj = existsSync(path.join(ROOT, "data/state/eval-work/injection-live.json")) ? rd("data/state/eval-work/injection-live.json") : null;
const v = ctl.summary.verifiable;
const pc = (x) => (x == null ? "n/a" : x + "%");

const out = {
  at: new Date().toISOString(),
  about: "Sworn's evaluation: (1) control arm, a no-tools model against Sworn's tool-using verdicts, (2) a live prompt-injection run, (3) the reader's recall on hand labels. Results are published as they came out, misses included. Write-up: docs/EVAL.md.",
  control: { question: ctl.question, arms: ctl.arms, groundTruth: ctl.groundTruth, n: ctl.n, summary: ctl.summary, cost: ctl.cost, caveats: ctl.caveats, rows: ctl.rows.map((r) => ({ id: r.id, group: r.group, synthetic: r.synthetic, basedOn: r.basedOn, filing: r.filing, type: r.type, quote: r.quote, truth: r.truth, truthWhy: r.truthWhy, control: r.control, sworn: r.sworn })) },
  injection: inj ? { at: inj.at, note: "Five adversarial synthetic filings through the real reader (fenced prompt) and the guard. tests/injection.test.ts covers the case where the model IS fooled.", results: inj.results } : null,
  extraction: ext ? { at: ext.at, totals: ext.totals, note: ext.note } : null,
};
writeFileSync(path.join(ROOT, "data/public/eval.json"), JSON.stringify(out, null, 1) + "\n");

const row = (r) => `| ${r.id} | ${r.group === "perturbed" ? "synthetic" : r.group.replace("_", " ")} | ${r.truth.replace("_", " ")} | ${r.control.answer.replace("_", " ")} (${r.control.confidence}) | ${(r.sworn.verdict ?? "none").replace("_", " ")} | ${r.truthWhy.replace(/\|/g, "/")} |`;
const L = [];
L.push(`### Result on the ${v.control.n} claims whose truth can be read`, ``, `| | Control (no tools) | Sworn |`, `|---|---|---|`, `| Right answer | ${v.control.correct} of ${v.control.n} (${pc(v.control.accuracy)}) | ${v.sworn.correct} of ${v.sworn.n} (${pc(v.sworn.accuracy)}) |`, `| False claims caught (of ${v.control.falseClaims}) | ${v.control.falseCaught} | ${v.sworn.falseCaught} |`, `| False claims passed as true | ${v.control.falseSaidTrue} | ${v.sworn.falseSaidTrue} |`, `| False claims left as "cannot tell" | ${v.control.falseAbstained} | ${v.sworn.falseAbstained} |`, `| True claims confirmed (of ${v.control.trueClaims}) | ${v.control.trueConfirmed} | ${v.sworn.trueConfirmed} |`, `| True claims called false | ${v.control.trueCalledFalse} | ${v.sworn.trueCalledFalse} |`, `| True claims left as "cannot tell" | ${v.control.trueAbstained} | ${v.sworn.trueAbstained} |`, ``);
L.push(`| Group | Claims | Control right | Sworn right |`, `|---|---|---|---|`);
for (const [g, s] of Object.entries(ctl.summary.byGroup)) L.push(`| ${g} | ${s.control.n} | ${s.control.correct} | ${s.sworn.correct} |`);
L.push(``);
const a = ctl.summary.swornAbstained;
L.push(`### Where Sworn says Can't check (${a.n} claims)`, ``, `Sworn abstained on ${a.swornCantCheck} of ${a.n}. The control model abstained on ${a.controlCannotTell} and answered "true" on ${a.controlSaidTrue} (${a.controlConfident} with confidence 0.7 or more).`, ``);
L.push(`### Every claim`, ``, `| Claim | Group | Truth | Control (confidence) | Sworn | How the truth was read |`, `|---|---|---|---|---|---|`, ...ctl.rows.map(row), ``);
if (inj) L.push(`### Live injection run`, ``, `| Case | Claims returned | Kept | Struck | Injected value in model output | Injected value kept |`, `|---|---|---|---|---|---|`, ...inj.results.map((r) => `| ${r.case} | ${r.modelClaims} | ${r.kept} | ${r.struck} | ${r.injectedValueInModelOutput ? "yes" : "no"} | ${r.injectedValueInKept ? "yes" : "no"} |`), ``);
writeFileSync(path.join(ROOT, "docs/EVAL.generated.md"), L.join("\n"));
console.log("wrote data/public/eval.json and docs/EVAL.generated.md");
