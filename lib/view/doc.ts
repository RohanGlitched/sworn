// Turns a filing's blocks + claims into the reviewed document: text chunks that carry
// claim marks, each claim chunk anchoring its margin rulings. Pure; runs on the server.
import { locateQuote, type Block, type BlockKind } from "../core/filing";
import type { Claim } from "../core/types";

export interface Seg {
  text: string;
  claimId?: string;
}
export interface DocBlock {
  id: string;
  kind: BlockKind;
  template: boolean;
  segs: Seg[];
  cells?: Seg[][];
  heads?: string[]; // column labels from the table's header row
  claimIds: string[];
}
export interface Chunk {
  key: string;
  blocks: DocBlock[];
  claimIds: string[]; // rulings anchored at this chunk, in document order
  collapsed?: { title: string; count: number };
  elided?: boolean; // excerpt mode: blocks were skipped before this chunk
}
export interface DocModel {
  chunks: Chunk[];
  order: string[]; // claim ids in document order
  unplaced: string[]; // claims whose quote could not be placed in the text
}

interface Loc {
  claimId: string;
  start: number;
  end: number;
  from?: number;
  to?: number;
}

function splitSegs(text: string, ranges: { from: number; to: number; claimId: string }[]): Seg[] {
  const rs = [...ranges].sort((a, b) => a.from - b.from);
  const out: Seg[] = [];
  let at = 0;
  for (const r of rs) {
    const from = Math.max(r.from, at);
    const to = Math.max(from, r.to);
    if (from > at) out.push({ text: text.slice(at, from) });
    if (to > from) out.push({ text: text.slice(from, to), claimId: r.claimId });
    at = Math.max(at, to);
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out.length ? out : [{ text }];
}

function toDocBlock(b: Block, locs: Loc[], i: number, heads?: string[]): DocBlock {
  const here = locs.filter((l) => l.start <= i && l.end >= i);
  const claimIds = here.map((l) => l.claimId);
  const whole = here.find((l) => l.from === undefined || l.start !== l.end || b.kind === "row");
  if (b.kind === "row" || b.kind === "thead") {
    const cells = (b.cells ?? b.text.split(" | ")).map((c) => [{ text: c, claimId: whole?.claimId }] as Seg[]);
    return { id: b.id, kind: b.kind, template: b.template, segs: [{ text: b.text, claimId: whole?.claimId }], cells, heads, claimIds };
  }
  if (whole) return { id: b.id, kind: b.kind, template: b.template, segs: [{ text: b.text, claimId: whole.claimId }], claimIds };
  const ranges = here.filter((l) => l.from !== undefined).map((l) => ({ from: l.from!, to: l.to!, claimId: l.claimId }));
  return { id: b.id, kind: b.kind, template: b.template, segs: splitSegs(b.text, ranges), claimIds };
}

export function buildDoc(blocks: Block[], claims: Claim[], opts: { only?: string[]; mode?: "full" | "excerpt"; hideTemplates?: boolean } = {}): DocModel {
  const mode = opts.mode ?? "full";
  const want = opts.only ? claims.filter((c) => opts.only!.includes(c.id)) : claims;
  const locs: Loc[] = [];
  const unplaced: string[] = [];
  for (const c of want) {
    const l = locateQuote(blocks, c.quote, c.section) ?? locateQuote(blocks, c.quote);
    if (!l) unplaced.push(c.id);
    else locs.push({ claimId: c.id, start: l.start, end: l.end, from: l.from, to: l.to });
  }
  locs.sort((a, b) => a.start - b.start || (a.from ?? 0) - (b.from ?? 0));
  const order = locs.map((l) => l.claimId);

  // which blocks to show
  const show = new Set<number>();
  if (mode === "full") {
    blocks.forEach((b, i) => {
      if (!(opts.hideTemplates && b.template)) show.add(i);
    });
  } else {
    const sections = new Set(locs.map((l) => blocks[l.start].section));
    blocks.forEach((b, i) => {
      if (b.kind === "h3" && sections.has(b.section)) show.add(i);
    });
    for (const l of locs) {
      for (let i = l.start; i <= l.end; i++) show.add(i);
      // a table claim keeps its header row
      if (blocks[l.start].kind === "row") {
        for (let j = l.start - 1; j >= 0 && (blocks[j].kind === "row" || blocks[j].kind === "thead"); j--) if (blocks[j].kind === "thead") {
          show.add(j);
          break;
        }
      }
    }
  }

  // sections without any claim collapse in full mode
  const claimSections = new Set(claims.map((c) => c.section));
  const chunks: Chunk[] = [];
  let cur: Chunk | null = null;
  let lastShown = -1;
  let lastClaimEnd = -1;
  const startsAt = new Map<number, Loc[]>();
  for (const l of locs) startsAt.set(l.start, [...(startsAt.get(l.start) ?? []), l]);

  const flush = () => {
    if (cur && cur.blocks.length) chunks.push(cur);
    cur = null;
  };
  let heads: string[] | undefined;
  const skippedText = (a: number, z: number) => blocks.slice(a, z).some((x) => !x.template && x.kind !== "thead" && x.text.trim());
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].kind === "thead") heads = blocks[i].cells ?? blocks[i].text.split(" | ");
    else if (blocks[i].kind !== "row") heads = undefined;
    if (!show.has(i)) continue;
    const b = blocks[i];
    if (b.kind === "thead") {
      lastShown = i;
      continue; // header labels are shown on each row instead
    }
    const elided = mode === "excerpt" && lastShown >= 0 && i !== lastShown + 1 && b.kind !== "h3" && skippedText(lastShown + 1, i);

    // collapsed section (full mode): h3 of a section with no claims swallows its body
    if (mode === "full" && b.kind === "h3" && b.section && !claimSections.has(b.section)) {
      flush();
      let j = i + 1;
      const body: DocBlock[] = [];
      while (j < blocks.length && blocks[j].kind !== "h3" && blocks[j].kind !== "h2") {
        if (blocks[j].kind === "thead") heads = blocks[j].cells ?? blocks[j].text.split(" | ");
        else if (blocks[j].kind !== "row") heads = undefined;
        if (show.has(j) && blocks[j].kind !== "thead") body.push(toDocBlock(blocks[j], locs, j, heads));
        j++;
      }
      chunks.push({ key: b.id, blocks: body, claimIds: [], collapsed: { title: b.text, count: body.filter((x) => !x.template).length } });
      lastShown = j - 1;
      i = j - 1;
      continue;
    }

    const starting = startsAt.get(i) ?? [];
    const db = toDocBlock(b, locs, i, heads);
    if (starting.length) {
      const c = cur as Chunk | null;
      const mergeRow = c && c.claimIds.length && b.kind === "row" && lastShown === i - 1 && c.blocks[c.blocks.length - 1].kind === "row";
      if (!mergeRow) {
        flush();
        cur = { key: b.id, blocks: [], claimIds: [], elided };
      }
      cur!.claimIds.push(...starting.map((l) => l.claimId));
      cur!.blocks.push(db);
      lastClaimEnd = Math.max(lastClaimEnd, ...starting.map((l) => l.end));
    } else if (cur && (cur as Chunk).claimIds.length && i <= lastClaimEnd) {
      (cur as Chunk).blocks.push(db); // still inside a multi-block claim
    } else {
      if (!cur || (cur as Chunk).claimIds.length || elided) {
        flush();
        cur = { key: b.id, blocks: [], claimIds: [], elided };
      }
      (cur as Chunk).blocks.push(db);
    }
    lastShown = i;
  }
  flush();
  return { chunks, order, unplaced };
}

/** Exhibit letters: one real sequence per page, over claims that have exhibits, in document order. */
export function lettersFor(order: string[], hasExhibits: (id: string) => boolean): Record<string, string> {
  const out: Record<string, string> = {};
  let n = 0;
  for (const id of order) if (hasExhibits(id)) out[id] = letter(n++);
  return out;
}
export function letter(i: number): string {
  let s = "";
  i++;
  while (i > 0) {
    const r = (i - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}
