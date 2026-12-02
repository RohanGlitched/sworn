// reader + guard: extract claims with the model, then check every claim by rule.
import { filingAnswerText, type Block } from "../lib/core/filing";
import { GeminiReader, HandReader, type Reader } from "../lib/extract/reader";
import { guardClaims } from "../lib/extract/guard";
import type { Claim, FilingMeta } from "../lib/core/types";
import { log, store, totals } from "./context";

export interface ClaimsFile {
  filingId: string;
  slug: string;
  extractedAt: string;
  reader: string;
  model: string;
  promptVersion: string;
  inputTokens?: number;
  outputTokens?: number;
  responseSha256?: string;
  kept: Claim[];
  struck: Claim[];
  stats: { returned: number; kept: number; struck: number; sweep: number };
}

export async function readFiling(slug: string, opts: { reader?: "gemini" | "hand"; force?: boolean; reguard?: boolean } = {}) {
  const meta = await store.readJSON<FilingMeta>("public", `filings/${slug}/meta.json`);
  const blocks = await store.readJSON<Block[]>("public", `filings/${slug}/blocks.json`);
  if (!meta || !blocks) throw new Error("Filing not ingested: " + slug);
  const existing = await store.readJSON<ClaimsFile>("public", `claims/${meta.filingId}.json`);
  if (existing && opts.reguard) {
    // re-apply the (deterministic) guard to the stored model answer; no model call
    const raws = (await store.list("state", "reader")).filter((k) => k.startsWith(`reader/${slug}-`)).sort();
    const last = raws.length ? await store.readJSON<any>("state", raws[raws.length - 1]) : null;
    if (last?.claims) {
      const { kept, struck } = guardClaims(meta, blocks, last.claims, "model");
      const sweep = kept.filter((c) => c.source === "rules").length;
      const file: ClaimsFile = { ...existing, kept, struck, stats: { returned: last.claims.length, kept: kept.length - sweep, struck: struck.length, sweep } };
      await store.writeJSON("public", `claims/${meta.filingId}.json`, file);
      await log({ actor: "guard", action: "re-checked stored claims with the current guard", reason: "guard v2: G2 reads month counts written in years; G5 type sanity; address sweep ignores joined words", subject: slug, outputs: `${kept.length - sweep} kept, ${struck.length} struck, ${sweep} found by rules` });
      return file;
    }
  }
  if (existing && !opts.force) {
    await log({ actor: "reader", action: "kept stored claims", reason: "filing version unchanged since last extraction", subject: slug });
    return existing;
  }
  const reader: Reader = opts.reader === "hand" ? new HandReader() : new GeminiReader();
  const answers = filingAnswerText(blocks);
  const res = await reader.read({ slug, issuer: meta.issuer, ticker: meta.ticker, filedDate: meta.filedDate, answers });
  totals.inputTokens += res.inputTokens ?? 0;
  totals.outputTokens += res.outputTokens ?? 0;
  await log({
    actor: "reader",
    action: res.error ? "extraction failed" : "extracted claims",
    reason: existing ? "re-extraction requested" : "new filing version",
    subject: slug,
    calls: [{ kind: "vertex", what: `${res.model} generateContent (${res.promptVersion})`, status: res.error ? 500 : 200, ms: res.ms, sha256: res.responseSha256 }],
    outputs: res.error ?? `${res.claims.length} claims returned`,
    cost: { inputTokens: res.inputTokens, outputTokens: res.outputTokens },
  });
  if (res.error && res.claims.length === 0) throw new Error(res.error);

  const { kept, struck } = guardClaims(meta, blocks, res.claims, reader.name === "hand" ? "hand" : "model");
  const sweep = kept.filter((c) => c.source === "rules").length;
  await log({
    actor: "guard",
    action: "checked every claim",
    reason: "G1 quote verbatim · G2 numbers and dates in the quote · G3 valid addresses · G4 omission sweep",
    subject: slug,
    outputs: `${kept.length - sweep} kept, ${struck.length} struck, ${sweep} addresses found by rules that the reader missed`,
  });
  const file: ClaimsFile = {
    filingId: meta.filingId,
    slug,
    extractedAt: new Date().toISOString(),
    reader: reader.name,
    model: res.model,
    promptVersion: res.promptVersion,
    inputTokens: res.inputTokens,
    outputTokens: res.outputTokens,
    responseSha256: res.responseSha256,
    kept,
    struck,
    stats: { returned: res.claims.length, kept: kept.length - sweep, struck: struck.length, sweep },
  };
  await store.writeJSON("public", `claims/${meta.filingId}.json`, file);
  // the raw model answer is kept privately for audit
  await store.writeJSON("state", `reader/${slug}-${Date.now()}.json`, res);
  return file;
}
