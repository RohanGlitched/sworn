// clerk: discovers filings and stores each version. Phase 1 ingests the saved filings in
// filings/*.md (fetched from Blockworks on Dec 2 2026) and reads the Blockworks sitemap
// to list filings not yet in the register.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { markTemplates, parseBlocks, parseHeader, type Block } from "../lib/core/filing";
import { REGISTRY } from "../lib/core/registry";
import type { FilingMeta } from "../lib/core/types";
import { log, store } from "./context";

export async function ingestSaved(dir = path.join(process.cwd(), "filings")) {
  const files = readdirSync(dir).filter((f) => f.endsWith(".md"));
  const parsed: { slug: string; md: string; meta: Partial<FilingMeta>; blocks: Block[] }[] = [];
  for (const f of files) {
    const slug = f.replace(/\.md$/, "");
    const md = readFileSync(path.join(dir, f), "utf8");
    parsed.push({ slug, md, meta: parseHeader(md), blocks: parseBlocks(md) });
  }
  markTemplates(parsed.map((p) => p.blocks));
  const index: FilingMeta[] = [];
  for (const p of parsed) {
    const reg = REGISTRY.find((r) => r.slug === p.slug);
    if (!reg) {
      await log({ actor: "clerk", action: "skipped a saved filing", reason: "not in the Solana registry", subject: p.slug });
      continue;
    }
    const meta: FilingMeta = {
      slug: p.slug,
      filingId: p.meta.filingId!,
      issuer: reg.issuer,
      ticker: reg.ticker,
      framework: p.meta.framework ?? "",
      ttfVersion: p.meta.ttfVersion ?? "",
      filedDate: p.meta.filedDate ?? "",
      status: p.meta.status ?? "",
      gaps: p.meta.gaps ?? "",
      sourceUrl: p.meta.sourceUrl ?? `https://blockworks.com/token-transparency/filing/${p.slug}`,
      fetched: p.meta.fetched ?? "",
      coingeckoId: reg.coingeckoId,
      mint: reg.mint,
      ...({ authoredBy: (p.meta as any).authoredBy } as any),
    };
    const prev = await store.readJSON<FilingMeta>("public", `filings/${p.slug}/meta.json`);
    await store.writeText("public", `filings/${p.slug}/${meta.filingId}.md`, p.md);
    await store.writeJSON("public", `filings/${p.slug}/meta.json`, meta);
    await store.writeJSON("public", `filings/${p.slug}/blocks.json`, p.blocks);
    const answerBlocks = p.blocks.filter((b) => !b.template && !b.kind.startsWith("h")).length;
    const isNew = !prev || prev.filingId !== meta.filingId || prev.filedDate !== meta.filedDate;
    await log({
      actor: "clerk",
      action: isNew ? "stored a new filing version" : "filing unchanged",
      reason: isNew ? (prev ? `new version: filed ${prev.filedDate} → ${meta.filedDate}` : "first ingest of a saved filing") : "same filing id and filed date",
      subject: p.slug,
      outputs: `${p.blocks.length} blocks, ${answerBlocks} answer blocks, TTF ${meta.framework} v${meta.ttfVersion}, filed ${meta.filedDate}`,
    });
    index.push(meta);
  }
  await store.writeJSON("public", "filings/index.json", index.sort((a, b) => a.issuer.localeCompare(b.issuer)));
  return index;
}

/** Read the Blockworks sitemaps and list filing slugs not yet in the register (no page fetches). */
export async function discover() {
  const slugs = new Set<string>();
  const calls: { kind: "fs"; what: string; status?: number; ms?: number }[] = [];
  for (const sm of ["https://blockworks.com/sitemap-0.xml", "https://blockworks.com/sitemap-1.xml"]) {
    const t0 = Date.now();
    try {
      const r = await fetch(sm, { headers: { "user-agent": "Mozilla/5.0 (compatible; SwornClerk/0.1)" }, signal: AbortSignal.timeout(20_000) });
      const txt = await r.text();
      calls.push({ kind: "fs", what: sm, status: r.status, ms: Date.now() - t0 });
      for (const m of txt.matchAll(/token-transparency\/filing\/([a-z0-9-]+)/g)) slugs.add(m[1]);
    } catch {
      calls.push({ kind: "fs", what: sm, status: 0, ms: Date.now() - t0 });
    }
  }
  const known = new Set(REGISTRY.map((r) => r.slug));
  const all = [...slugs].sort();
  const pending = all.filter((s) => !known.has(s));
  await store.writeJSON("public", "discovered.json", { at: new Date().toISOString(), total: all.length, inRegister: all.filter((s) => known.has(s)), pending });
  await log({
    actor: "clerk",
    action: "read the Blockworks sitemaps",
    reason: "clerk.discover (daily 02:00 UTC)",
    calls,
    outputs: `${all.length} filing slugs; ${pending.length} not yet checked for Solana membership`,
  });
  return { total: all.length, pending: pending.length };
}
