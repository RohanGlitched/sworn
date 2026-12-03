import "server-only";
// The hero sheet: three real rulings from one filing, replayed on the filing's own words, and the
// chapter's wallet story from the same filing. Everything is read from the stored run.
//
// Which case plays is one setting: HERO_CASE (env) or DEFAULT_CASE below. A case is refused, and the
// next one in CASE_ORDER plays instead, while any of its rulings is withheld (under review) or its
// filing has a notice that is open, so nothing under review can reach the home page.
import { getFiling, getNotices, getSeal } from "@/lib/server/data";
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
  lastLetter: string;
}

export interface HeroCase {
  slug: string;
  /** Three claims, in the order they appear in the filing. */
  claims: string[];
  /** A declared-wallet ruling (W-201 with a timeline) for the chapter. */
  chapter: string;
}

export const HERO_CASES: Record<string, HeroCase> = {
  // Streamflow: the allocation adds up, then 70% of supply burned after filing, and the reserve wallet emptied by those burns
  streamflow: { slug: "streamflow", claims: ["streamflow-c05", "streamflow-c06", "streamflow-c08"], chapter: "streamflow-c08" },
  // Sanctum: the allocation adds up, a team wallet holds, and the Community Cold Multisig's 250M burned
  cloud: { slug: "cloud", claims: ["cloud-c02", "withheld-claim", "cloud-c06"], chapter: "cloud-c06" },
  // Jito: shown only once its notices are checked by hand and published
  jito: { slug: "jito", claims: ["jito-c02", "withheld-claim", "withheld-claim"], chapter: "withheld-claim" },
};
export const DEFAULT_CASE = "streamflow";
const CASE_ORDER = ["streamflow", "cloud", "jito"];

/** Why a case can't play now, or null when it can. */
async function refusal(c: HeroCase): Promise<string | null> {
  const f = await getFiling(c.slug);
  if (!f?.rulings || !f.claims) return "not ruled";
  const ids = [...c.claims, c.chapter];
  for (const id of ids) {
    const r = f.rulings.rulings.find((x) => x.claimId === id);
    if (!r) return `${id} has no ruling`;
    if (r.verdict === "under_review" || r.withheld) return `${id} is under review`;
  }
  const open = (await getNotices()).filter((n) => !n.demo && n.slug === c.slug && (n.status ?? "open") === "open");
  if (open.some((n) => n.underReview)) return "a notice on this filing is under review";
  if (open.some((n) => ids.includes(n.claimId))) return "a notice on one of its claims is open";
  if (!f.rulings.rulings.find((x) => x.claimId === c.chapter)?.timeline?.length) return "the chapter ruling has no wallet history";
  return null;
}

/** The case the home page plays: HERO_CASE if it may play, else the first that may. */
export async function heroCase(): Promise<(HeroCase & { key: string; asked: string; refused: string | null }) | null> {
  const asked = (process.env.HERO_CASE || DEFAULT_CASE).toLowerCase();
  const order = [asked, ...CASE_ORDER.filter((k) => k !== asked)].filter((k) => HERO_CASES[k]);
  let refused: string | null = null;
  for (const key of order) {
    const why = await refusal(HERO_CASES[key]);
    if (!why) return { ...HERO_CASES[key], key, asked, refused };
    if (key === asked) refused = why;
  }
  return null;
}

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
  // a claim that ends the passage mid-sentence says it was cut
  if (out[out.length - 1] === segs[i] && !/[.;:!?)"”]\s*$/.test(segs[i].text)) out.push({ text: " …" });
  return out;
}

export async function heroData(c: HeroCase | null): Promise<HeroData | null> {
  if (!c) return null;
  const slug = c.slug;
  const WANT = c.claims;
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
    lastLetter: Object.values(letters).at(-1) ?? "",
  };
}
