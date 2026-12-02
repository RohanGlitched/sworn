// eval: the reader's first run against hand labels written before it (fixtures/eval/labels.json).
// Recall on the labelled set, guard strikes, and addresses the sweep caught. Published unedited.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Claim, FilingMeta } from "../lib/core/types";
import { log, store } from "./context";

interface Label {
  id: string;
  section: string;
  type: string;
  key: string | number | null;
  what: string;
}

function keyMatches(c: Claim, l: Label): boolean {
  if (c.type !== l.type) return false;
  if (l.key === null) return c.section === l.section;
  if (typeof l.key === "string") return c.values.address === l.key || (c.values.addresses ?? []).includes(l.key);
  const nums: number[] = [];
  const v = c.values as any;
  for (const k of ["amount", "percent", "total", "grant", "tgeAmount", "m", "n"]) if (typeof v[k] === "number") nums.push(v[k]);
  for (const r of v.rows ?? []) for (const k of ["amount", "percent"]) if (typeof r[k] === "number") nums.push(r[k]);
  if (v.expression) for (const x of String(v.expression).match(/\d+(?:\.\d+)?/g) ?? []) nums.push(Number(x));
  return nums.some((x) => Math.abs(x - (l.key as number)) <= Math.abs(l.key as number) * 1e-4);
}

export async function runEval() {
  const labels = JSON.parse(readFileSync(path.join(process.cwd(), "fixtures", "eval", "labels.json"), "utf8"));
  const out: any = { at: new Date().toISOString(), note: labels.note, filings: [] as any[] };
  let found = 0;
  let total = 0;
  let foundByRules = 0;
  for (const [slug, ls] of Object.entries(labels.labels as Record<string, Label[]>)) {
    const meta = await store.readJSON<FilingMeta>("public", `filings/${slug}/meta.json`);
    if (!meta) continue;
    const cf = await store.readJSON<any>("public", `claims/${meta.filingId}.json`);
    const kept: Claim[] = cf?.kept ?? [];
    const struck: Claim[] = cf?.struck ?? [];
    const rows = ls.map((l) => {
      const k = kept.find((c) => keyMatches(c, l));
      const s = !k ? struck.find((c) => keyMatches(c, l)) : undefined;
      return { ...l, result: k ? (k.source === "rules" ? "found by rules" : "found") : s ? "struck by guard" : "missed", claimId: k?.id ?? s?.id ?? null };
    });
    const f = rows.filter((r) => r.result === "found" || r.result === "found by rules").length;
    foundByRules += rows.filter((r) => r.result === "found by rules").length;
    found += f;
    total += rows.length;
    out.filings.push({ slug, model: cf?.model, labelled: rows.length, found: f, recall: f / rows.length, struck: struck.length, returned: cf?.stats?.returned, rows });
  }
  out.totals = { labelled: total, found, recall: total ? found / total : 0, foundByRules };
  await store.writeJSON("public", "eval/extraction.json", out);
  await log({ actor: "reader", action: "scored the first extraction run against hand labels", reason: "R1/R5: labels written before the model ran; published unedited", outputs: `${found} of ${total} labelled claims found (${((found / total) * 100).toFixed(0)}%), ${foundByRules} only by the rules sweep` });
  for (const f of out.filings) console.log(f.slug.padEnd(9), `${f.found}/${f.labelled}`, f.rows.filter((r: any) => r.result !== "found").map((r: any) => `${r.id}:${r.result}`).join(" "));
}
