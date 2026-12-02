import "server-only";
// The hero sheet: three real rulings from the Jito filing, replayed on the issuer's own words.
// Everything is read from the stored run; nothing here is typed in by hand.
import { getFiling, getSeal } from "@/lib/server/data";
import { buildDoc, lettersFor } from "@/lib/view/doc";
import type { Verdict } from "@/lib/core/types";
import { rowClause } from "@/lib/view/ui";

export interface HeroSeg {
  text: string;
  claimId?: string;
}
export interface HeroPassage {
  claimId: string;
  section: string; // "7(a)"
  title: string; // the section heading, when this passage opens it
  kind: "p" | "row";
  segs: HeroSeg[]; // paragraph text
  fields?: { k: string; v: string }[]; // a table row, as label and value
  clause?: string; // the implied fact a row claim carries, e.g. "holds JTO for this role"
  verdict: Verdict;
  note: string; // the ruling's headline, first clause
  letter: string;
}
export interface HeroData {
  slug: string;
  issuer: string;
  ticker: string;
  filedDate: string;
  authoredBy?: string;
  ruledAt: string;
  passages: HeroPassage[];
  seal: { id: string; count: number; cluster: string } | null;
}

const WANT = ["jito-c02", "withheld-claim", "withheld-claim"];

/** Cut a long paragraph down to the claim and a little context, marking each cut. */
function trimSegs(segs: HeroSeg[], max = 230): HeroSeg[] {
  const i = segs.findIndex((s) => s.claimId);
  if (i < 0) return segs;
  const out: HeroSeg[] = [];
  const before = segs.slice(0, i).map((s) => s.text).join("");
  if (before.trim()) {
    const tail = before.length > 70 ? "… " + before.slice(before.lastIndexOf(". ", before.length - 2) + 2) : before;
    out.push({ text: tail.length > 90 ? "… " : tail });
  }
  out.push(segs[i]);
  let room = max - segs[i].text.length;
  const after = segs.slice(i + 1).map((s) => s.text).join("");
  if (after.trim() && room > 40) {
    const cut = after.slice(0, room);
    const stop = cut.lastIndexOf(". ");
    out.push({ text: stop > 20 ? cut.slice(0, stop + 1) + " …" : " …" });
  } else if (after.trim()) out.push({ text: " …" });
  return out;
}

export async function heroData(slug = "jito"): Promise<HeroData | null> {
  const f = await getFiling(slug);
  if (!f || !f.claims || !f.rulings) return null;
  const rulings = Object.fromEntries(f.rulings.rulings.map((r) => [r.claimId, r]));
  const full = buildDoc(f.blocks, f.claims.kept, { mode: "excerpt", hideTemplates: true });
  const letters = lettersFor(full.order, (id) => (rulings[id]?.exhibits.length ?? 0) > 0);
  const doc = buildDoc(f.blocks, f.claims.kept, { only: WANT.filter((id) => rulings[id]), mode: "excerpt", hideTemplates: true });
  const claims = Object.fromEntries(f.claims.kept.map((c) => [c.id, c]));
  const titles = new Map<string, string>();
  for (const b of f.blocks) if (b.kind === "h3" && b.section) titles.set(b.section, b.text.replace(/^\d+\.\s*/, ""));
  const passages: HeroPassage[] = [];
  const seenSection = new Set<string>();
  for (const ch of doc.chunks) {
    for (const id of ch.claimIds) {
      const r = rulings[id];
      const c = claims[id];
      if (!r || !c) continue;
      const b = ch.blocks.find((x) => x.claimIds.includes(id) && x.kind !== "h3");
      if (!b) continue;
      const sub = c.sub ? (c.sub.startsWith("(") ? c.sub : `(${c.sub})`) : "";
      const title = seenSection.has(c.section) ? "" : titles.get(c.section) ?? "";
      seenSection.add(c.section);
      const note = r.headline.split(/;\s*/)[0];
      if (b.kind === "row" && b.cells) {
        const fields = b.cells
          .map((cell, k) => ({ k: (b.heads?.[k] ?? "").replace(/ Mechanism$/, ""), v: cell.map((s) => s.text).join("").trim() }))
          .filter((x) => x.v && /function|chain|address|control/i.test(x.k));
        passages.push({ claimId: id, section: `${c.section}${sub}`, title, kind: "row", segs: [], fields, clause: rowClause(r.said) ?? undefined, verdict: r.verdict, note, letter: letters[id] ?? "" });
      } else {
        passages.push({ claimId: id, section: `${c.section}${sub}`, title, kind: "p", segs: trimSegs(b.segs.map((s) => ({ text: s.text, claimId: s.claimId === id ? id : undefined }))), verdict: r.verdict, note, letter: letters[id] ?? "" });
      }
    }
  }
  const seal = await getSeal();
  return {
    slug,
    issuer: f.meta.issuer,
    ticker: f.meta.ticker,
    filedDate: f.meta.filedDate,
    authoredBy: f.meta.authoredBy,
    ruledAt: f.rulings.ruledAt,
    passages,
    seal: seal ? { id: seal.id, count: seal.count, cluster: seal.cluster } : null,
  };
}
