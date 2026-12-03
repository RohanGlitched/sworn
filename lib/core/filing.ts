// Filing parsing: header, blocks (headings, paragraphs, list items, table rows),
// template detection, and quote location. Deterministic; no model.
import type { FilingMeta } from "./types";

export type BlockKind = "h2" | "h3" | "h4" | "p" | "li" | "row" | "thead";

export interface Block {
  id: string; // b0012
  kind: BlockKind;
  section: string | null; // "11"
  sub: string | null; // "(a)"
  text: string; // display text, normalised (no markdown emphasis)
  cells?: string[];
  depth?: number; // list indent
  template: boolean; // TTF template language (instructions), not the issuer's answer
}

export function normalize(s: string): string {
  return s
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/ /g, " ")
    .replace(/[\u200b\u200c\u200d\u2060\ufeff]/g, "") // zero-width characters hide text from readers, not from models
    .replace(/\*\*|__|`/g, "")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lowercase, no whitespace, no table pipes: the form used to match quotes. */
export function compact(s: string): string {
  return normalize(s).toLowerCase().replace(/[\s|]+/g, "");
}

export function parseHeader(md: string): Partial<FilingMeta> {
  const m = md.match(/<!--([\s\S]*?)-->/);
  const h = m ? m[1] : "";
  const get = (re: RegExp) => h.match(re)?.[1]?.trim() ?? "";
  const meta: Partial<FilingMeta> = {
    sourceUrl: get(/Source:\s*(\S+)/),
    fetched: get(/Fetched:\s*([0-9-]+)/),
    filingId: get(/Filing id:\s*([0-9a-f-]+)/),
    framework: get(/framework\s+(B\d)/),
    ttfVersion: get(/TTF v([0-9.]+)/),
    filedDate: get(/filed\s+([0-9]{4}-[0-9]{2}-[0-9]{2})/),
    status: get(/status\s+(\w+)/),
    gaps: get(/\|\s*(Partial[^|]*|Complete[^|]*)\|/),
  };
  const src = get(/\|\s*source\s+(\w+)/);
  (meta as any).authoredBy = src || "Issuer";
  const issuer = md.match(/^# Token Transparency Filing\s*[—-]\s*(.+)$/m)?.[1]?.trim();
  if (issuer) meta.issuer = issuer;
  return meta;
}

export function parseBlocks(md: string): Block[] {
  // the first comment is the header; any later HTML comment is hidden text a reader never sees but a model would
  const body = md.replace(/<!--[\s\S]*?-->/, "").replace(/<!--[\s\S]*?(-->|$)/g, "");
  const lines = body.split(/\r?\n/);
  const blocks: Block[] = [];
  let section: string | null = null;
  let sub: string | null = null;
  let para: string[] = [];
  let inTable = false;
  let started = false;
  const push = (b: Omit<Block, "id" | "template">) => {
    blocks.push({ ...b, id: "b" + String(blocks.length).padStart(4, "0"), template: false });
  };
  const flush = () => {
    if (para.length) {
      push({ kind: "p", section, sub, text: normalize(para.join(" ")) });
      para = [];
    }
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    if (/^# /.test(line)) {
      flush();
      continue;
    }
    if (/^## /.test(line)) {
      flush();
      started = true;
      inTable = false;
      if (/^## Attribution/i.test(line)) section = "attribution";
      push({ kind: "h2", section: section === "attribution" ? "attribution" : null, sub: null, text: normalize(line.slice(3)) });
      continue;
    }
    if (!started) continue; // skip the "- Filing: …" metadata list above the first part
    const h3 = line.match(/^###\s+(\d+)\.\s*(.*)$/);
    if (h3) {
      flush();
      inTable = false;
      section = h3[1];
      sub = null;
      push({ kind: "h3", section, sub, text: normalize(h3[1] + ". " + h3[2]) });
      continue;
    }
    const h4 = line.match(/^####\s+(.*)$/);
    if (h4) {
      flush();
      inTable = false;
      const lab = h4[1].match(/^\(([a-z])\)/i);
      sub = lab ? "(" + lab[1].toLowerCase() + ")" : null;
      push({ kind: "h4", section, sub, text: normalize(h4[1]) });
      continue;
    }
    if (/^\s*\|/.test(line)) {
      flush();
      if (/^\s*\|\s*:?-{2,}/.test(line)) continue; // separator row
      const cells = line
        .trim()
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((c) => normalize(c));
      push({ kind: inTable ? "row" : "thead", section, sub, text: cells.filter(Boolean).join(" | "), cells });
      inTable = true;
      continue;
    }
    inTable = false;
    const li = line.match(/^(\s*)[-*]\s+(.*)$/);
    if (li) {
      flush();
      push({ kind: "li", section, sub, text: normalize(li[2]), depth: Math.floor(li[1].length / 2) });
      continue;
    }
    if (line.trim() === "") {
      flush();
      continue;
    }
    para.push(line.trim());
  }
  flush();
  return blocks;
}

/**
 * Mark template blocks: any block whose text appears (normalised) in at least
 * `minFilings` filings, or that starts with "Instructions:" / "Definition:".
 * Headings are never template (they carry the section structure).
 */
export function markTemplates(all: Block[][], minFilings = 2): void {
  const count = new Map<string, number>();
  for (const blocks of all) {
    const seen = new Set<string>();
    for (const b of blocks) {
      if (b.kind.startsWith("h")) continue;
      const k = b.text.toLowerCase();
      if (k.length < 25 || seen.has(k)) continue;
      seen.add(k);
      count.set(k, (count.get(k) ?? 0) + 1);
    }
  }
  for (const blocks of all) {
    let inInstr = false;
    for (const b of blocks) {
      if (b.kind.startsWith("h")) {
        inInstr = false;
        continue;
      }
      const k = b.text.toLowerCase();
      if (/^(instructions|definition):/i.test(b.text)) {
        b.template = true;
        inInstr = true;
        continue;
      }
      if ((count.get(k) ?? 0) >= minFilings && k.length >= 25) {
        b.template = true;
        continue;
      }
      // short bullet lines that continue an instruction list (e.g. "- (a) Entity — Type and jurisdiction.")
      if (inInstr && b.kind === "li" && (count.get(k) ?? 0) >= minFilings) b.template = true;
      if (!b.template) inInstr = false;
    }
  }
}

/** Text of a section (answers only) used for quote checks. */
export function sectionText(blocks: Block[], section: string, includeTemplate = false): string {
  return blocks
    .filter((b) => b.section === section && (includeTemplate || !b.template))
    .map((b) => b.text)
    .join(" ");
}

export function filingAnswerText(blocks: Block[]): string {
  return blocks
    .filter((b) => !b.template && b.section && b.section !== "attribution")
    .map((b) => "§" + b.section + (b.sub ? b.sub : "") + " " + b.text)
    .join("\n");
}

export interface QuoteLocation {
  start: number; // block index
  end: number; // block index (inclusive)
  // character range inside the start block's display text when start === end
  from?: number;
  to?: number;
}

/** Locate a quote in the blocks (whitespace- and case-insensitive). */
export function locateQuote(blocks: Block[], quote: string, section?: string | null): QuoteLocation | null {
  const q = compact(quote);
  if (!q) return null;
  const idx = blocks.map((b, i) => ({ b, i })).filter(({ b }) => !section || b.section === section || !b.section);
  // single-block match first
  for (const { b, i } of idx) {
    const c = compact(b.text);
    const at = c.indexOf(q);
    if (at >= 0) {
      const map = compactMap(b.text);
      return { start: i, end: i, from: map[at], to: (map[at + q.length - 1] ?? b.text.length - 1) + 1 };
    }
  }
  // multi-block: concatenate consecutive blocks
  const cs = idx.map(({ b }) => compact(b.text));
  for (let s = 0; s < idx.length; s++) {
    let acc = "";
    for (let e = s; e < Math.min(idx.length, s + 40); e++) {
      acc += cs[e];
      if (acc.includes(q)) {
        // tighten the start: the latest start whose window still contains the quote
        let st = s;
        while (st < e && cs.slice(st + 1, e + 1).join("").includes(q)) st++;
        return { start: idx[st].i, end: idx[e].i };
      }
      if (acc.length > q.length + 6000) break;
    }
  }
  return null;
}

/** Map from compact-string index to display-text index. */
function compactMap(text: string): number[] {
  const out: number[] = [];
  const t = normalize(text);
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (/[\s|]/.test(ch)) continue;
    out.push(i);
  }
  return out;
}

const MONTH_NO: Record<string, string> = { january: "01", february: "02", march: "03", april: "04", may: "05", june: "06", july: "07", august: "08", september: "09", october: "10", november: "11", december: "12" };

/** A launch date written in the filing, e.g. "TGE (December 7, 2023)". Deterministic. */
export function tgeDateFrom(blocks: Block[]): string | null {
  const text = blocks.filter((b) => !b.template).map((b) => b.text).join(" ");
  const m = text.match(/\b(?:TGE|token generation event|launch(?:ed)?)\b[^.]{0,40}?\(?\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})/i);
  if (m) return `${m[3]}-${MONTH_NO[m[1].toLowerCase()]}-${m[2].padStart(2, "0")}`;
  const iso = text.match(/\bTGE\b[^.]{0,30}?(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : null;
}
