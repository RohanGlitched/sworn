// clerk: discovers filings and stores each version. Phase 1 ingests the saved filings in
// filings/*.md (fetched from Blockworks on Dec 2 2026) and reads the Blockworks sitemap
// to list filings not yet in the register.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { markTemplates, parseBlocks, parseHeader, type Block } from "../lib/core/filing";
import { REGISTRY, type RegistryEntry } from "../lib/core/registry";
import type { FilingMeta, LogCall } from "../lib/core/types";
import { log, store, takeCalls } from "./context";

export async function ingestSaved(dir = path.join(process.cwd(), "filings")) {
  const files = readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "sworn-demo.md");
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
      authoredBy: (p.meta as any).authoredBy,
    };
    const prev = await store.readJSON<FilingMeta>("public", `filings/${p.slug}/meta.json`);
    await store.writeText("public", `filings/${p.slug}/${meta.filingId}.md`, p.md);
    await store.writeJSON("public", `filings/${p.slug}/meta.json`, meta);
    await store.writeJSON("public", `filings/${p.slug}/blocks.json`, p.blocks);
    const ctxFile = path.join(dir, "context", p.slug + ".json");
    if (existsSync(ctxFile)) await store.writeJSON("public", `context/${p.slug}.json`, JSON.parse(readFileSync(ctxFile, "utf8")));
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

/** Read the Blockworks sitemaps and list every filing slug (no page fetches). */
export async function sitemapSlugs() {
  const slugs = new Set<string>();
  const calls: LogCall[] = [];
  for (const sm of ["https://blockworks.com/sitemap-0.xml", "https://blockworks.com/sitemap-1.xml"]) {
    const t0 = Date.now();
    try {
      const r = await fetch(sm, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000) });
      const txt = await r.text();
      calls.push({ kind: "fs", what: sm, status: r.status, ms: Date.now() - t0 });
      for (const m of txt.matchAll(/token-transparency\/filing\/([a-z0-9-]+)/g)) slugs.add(m[1]);
    } catch {
      calls.push({ kind: "fs", what: sm, status: 0, ms: Date.now() - t0 });
    }
  }
  return { slugs: [...slugs].sort(), calls };
}

const UA = "Mozilla/5.0 (compatible; SwornClerk/0.2)";

interface PageFiling {
  slug: string;
  assetSlug: string | null;
  name: string | null;
  ticker: string | null;
  id: string;
  frameworkType: string;
  ttfVersion: string;
  filedDate: string;
  filingStatus: string;
  sourceType: string;
  gaps: string;
  markdown: string;
  filename: string;
}

/** Fetch one filing page and read its __NEXT_DATA__ (filing fields + the Markdown export). */
export async function fetchFilingPage(slug: string): Promise<PageFiling | null> {
  const cached = await store.readJSON<PageFiling & { at: string }>("state", `bw/${slug}.json`);
  if (cached && Date.now() - new Date(cached.at).getTime() < 3 * 86400_000) return cached;
  const r = await fetch(`https://blockworks.com/token-transparency/filing/${slug}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) return null;
  const h = await r.text();
  const m = h.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  const p = JSON.parse(m[1])?.props?.pageProps;
  const f = p?.filing;
  if (!f?.id || !p?.markdownDownload?.markdown) return null;
  let proto: any = {};
  try {
    proto = typeof f.protocol === "string" ? JSON.parse(f.protocol) : f.protocol ?? {};
  } catch {}
  let status: any = {};
  try {
    status = typeof f.status === "string" ? JSON.parse(f.status) : f.status ?? {};
  } catch {}
  const out: PageFiling = {
    slug,
    assetSlug: f.assetSlug ?? null,
    name: proto.name ?? null,
    ticker: proto.ticker ?? null,
    id: f.id,
    frameworkType: f.frameworkType,
    ttfVersion: f.ttfVersion,
    filedDate: f.filedDate,
    filingStatus: f.filingStatus,
    sourceType: f.sourceType ?? "Issuer",
    gaps: status.completionLabel ?? "",
    markdown: p.markdownDownload.markdown,
    filename: p.markdownDownload.filename ?? f.id + ".md",
  };
  await store.writeJSON("state", `bw/${slug}.json`, { ...out, at: new Date().toISOString() });
  return out;
}

/**
 * clerk.discover: sitemap → each filing page → assetSlug → Coingecko platforms.solana.
 * Solana filings not yet in the register are saved to filings/<slug>.md and appended to
 * filings/registry.json; the reader and examiner pick them up on the next run.
 */
export async function discover(opts: { trigger?: string; limit?: number } = {}) {
  const { slugs, calls } = await sitemapSlugs();
  const reg: RegistryEntry[] = JSON.parse(readFileSync(REG_FILE, "utf8"));
  const known = new Set(reg.map((r) => r.slug));
  const { cg, cgPaths } = await import("../lib/core/cg");
  const list = await cg<any[]>(cgPaths.coinsListPlatforms(), "Every coin with its platform addresses");
  const solanaOf = new Map<string, string>();
  for (const c of list.data ?? []) if (c?.platforms?.solana) solanaOf.set(c.id, c.platforms.solana);
  const symbolOf = new Map<string, string>((list.data ?? []).map((c: any) => [c.id, String(c.symbol ?? "").toUpperCase()]));
  const results: { slug: string; assetSlug: string | null; solana: boolean; added?: boolean; why?: string }[] = [];
  const pending = slugs.filter((s) => !known.has(s)).slice(0, opts.limit ?? 1000);
  for (const slug of pending) {
    let pf: PageFiling | null = null;
    try {
      pf = await fetchFilingPage(slug);
    } catch {}
    await new Promise((r) => setTimeout(r, 900));
    if (!pf) {
      results.push({ slug, assetSlug: null, solana: false, why: "page not readable" });
      continue;
    }
    const mint = pf.assetSlug ? solanaOf.get(pf.assetSlug) : undefined;
    if (!mint) {
      results.push({ slug, assetSlug: pf.assetSlug, solana: false, why: pf.assetSlug ? "Coingecko lists no Solana address for this coin" : "filing carries no Coingecko id" });
      continue;
    }
    if (reg.some((r) => r.coingeckoId === pf!.assetSlug)) {
      results.push({ slug, assetSlug: pf.assetSlug, solana: true, why: "same coin as a filing already in the register" });
      continue;
    }
    // A Solana address alone is not enough: bridged copies of tokens native to other chains
    // (wrapped AAVE, WLFI…) can't be checked against a filing about the native token.
    const coin = await cg<any>(cgPaths.coin(pf.assetSlug!), "Coin record (asset platform)");
    const native = coin.data?.asset_platform_id ?? null;
    if (native !== "solana") {
      results.push({ slug, assetSlug: pf.assetSlug, solana: false, why: `Solana address is a bridged copy; Coingecko's asset platform is ${native ?? "its own chain"}` });
      continue;
    }
    const header = `<!--\nSource: https://blockworks.com/token-transparency/filing/${slug}\nFetched: ${new Date().toISOString().slice(0, 10)} (UTC), via HTTPS GET of the public filing page; text is the page's own "markdownDownload" export (${pf.filename}).\nFiling id: ${pf.id} | framework ${pf.frameworkType} | TTF v${pf.ttfVersion} | filed ${pf.filedDate} | status ${pf.filingStatus} | ${pf.gaps} | source ${pf.sourceType}\nBlockworks asset slug (Coingecko coin id): ${pf.assetSlug}\nSaved by the clerk's sitemap sweep. Text is the filing as published by Blockworks; not edited.\n-->\n\n`;
    writeFileSync(path.join(process.cwd(), "filings", slug + ".md"), header + pf.markdown.replace(/\r\n/g, "\n"));
    reg.push({ slug, issuer: pf.name ?? slug, ticker: (pf.ticker ?? symbolOf.get(pf.assetSlug!) ?? slug).toUpperCase(), coingeckoId: pf.assetSlug!, mint });
    results.push({ slug, assetSlug: pf.assetSlug, solana: true, added: true });
  }
  writeFileSync(REG_FILE, JSON.stringify(reg, null, 1) + "\n");
  const added = results.filter((r) => r.added).map((r) => r.slug);
  await store.writeJSON("public", "discovered.json", { at: new Date().toISOString(), total: slugs.length, inRegister: reg.map((r) => r.slug), checked: results });
  await log({
    actor: "clerk",
    action: "swept the Blockworks sitemaps for Solana filings",
    reason: opts.trigger ?? "trigger: manual (CLI)",
    calls: [...calls, ...takeCalls()],
    outputs: `${slugs.length} filing slugs; ${pending.length} checked; ${added.length} new Solana filings saved${added.length ? ": " + added.join(", ") : ""}`,
  });
  return { total: slugs.length, checked: pending.length, added };
}

const REG_FILE = path.join(process.cwd(), "filings", "registry.json");

/**
 * Sworn's own demonstration filing (filings/sworn-demo.md) for its devnet token. Stored like
 * any filing, but flagged demo + devnet and never added to filings/index.json, so it never
 * enters the register's counts.
 */
export async function ingestDemo(dir = path.join(process.cwd(), "filings")) {
  const md = readFileSync(path.join(dir, "sworn-demo.md"), "utf8");
  const tokenFile = path.join(process.cwd(), "data", "public", "demo", "token.json");
  const token = existsSync(tokenFile) ? JSON.parse(readFileSync(tokenFile, "utf8")) : null;
  if (!token?.mint) throw new Error("Run scripts/demo-setup.ts first (no devnet token yet).");
  const h = parseHeader(md);
  const blocks = parseBlocks(md);
  for (const b of blocks) if (/^Instructions:/i.test(b.text)) b.template = true;
  const meta: FilingMeta = {
    slug: "sworn-demo",
    filingId: h.filingId!,
    issuer: "Sworn Demonstration Exhibit",
    ticker: "EXHBT",
    framework: h.framework ?? "B2",
    ttfVersion: h.ttfVersion ?? "2.0",
    filedDate: h.filedDate ?? "",
    status: "current",
    gaps: "Complete",
    sourceUrl: h.sourceUrl ?? "/demo",
    fetched: h.fetched ?? "",
    coingeckoId: "",
    mint: token.mint,
    decimals: token.decimals,
    tokenProgram: token.program,
    demo: true,
    authoredBy: "Sworn (demonstration)",
    cluster: "devnet",
  };
  await store.writeText("public", `filings/sworn-demo/${meta.filingId}.md`, md);
  await store.writeJSON("public", "filings/sworn-demo/meta.json", meta);
  await store.writeJSON("public", "filings/sworn-demo/blocks.json", blocks);
  await store.writeJSON("public", "demo/token.json", token);
  await log({ actor: "clerk", action: "stored the demonstration filing", reason: "trigger: manual (CLI) · demonstration filing written by Sworn for its devnet token; kept out of the register's counts", subject: "sworn-demo", outputs: `${blocks.length} blocks, mint ${token.mint} (devnet)` });
  return meta;
}
