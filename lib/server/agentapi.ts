import "server-only";
// What other agents ask Sworn before they act: one token's register status, one ruling, the open
// notices, the latest seal. Everything here reads the gated public files (a ruling under review
// is only ever "under_review" with its notice number), never Coingecko or the chain live.
import { isPubkey } from "../core/address";
import { leafNode, proofFromNodes, sealNodes } from "../core/hash";
import { apiView } from "../core/notices";
import { getFiling, getIndex, getNotices, getSeal } from "./data";
import { SITE_URL } from "../../app/_lib/site";

const BAD = ["differs", "breached", "changed", "doesnt_add_up"] as const;
export const NOT_ADVICE = "An automated comparison of a published filing with public chain and market data. Not a legal finding, an audit opinion or investment advice.";

export type CheckStatus = "no_filing" | "no_findings" | "findings" | "not_final";

async function sealRef() {
  const s = await getSeal();
  return s ? { id: s.id, root: s.root, count: s.count, cluster: s.cluster, tx: s.tx ?? null, at: s.at } : null;
}

export async function checkToken(mint: string) {
  if (!isPubkey(mint)) return { ok: false as const, error: "Not a Solana address (32 bytes, base58).", status: 400 };
  const idx = await getIndex();
  const meta = idx.find((m) => m.mint === mint);
  const seal = await sealRef();
  if (!meta) {
    return { ok: true as const, body: { mint, filingFound: false, status: "no_filing" as CheckStatus, summary: "Sworn holds no filing for this mint. That says nothing about the token.", registerSize: idx.filter((m) => !m.demo).length, lastSeal: seal, disclaimer: NOT_ADVICE } };
  }
  const f = await getFiling(meta.slug);
  const counts = f?.rulings?.counts ?? null;
  const notices = (await getNotices()).filter((n) => n.slug === meta.slug && (n.status ?? "open") === "open");
  const findings = counts ? BAD.reduce((s, k) => s + (counts[k] ?? 0), 0) : 0;
  const review = counts?.under_review ?? 0;
  const status: CheckStatus = !counts ? "no_findings" : review > 0 || notices.some((n) => n.underReview) ? "not_final" : findings > 0 ? "findings" : "no_findings";
  const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;
  return {
    ok: true as const,
    body: {
      mint,
      filingFound: true,
      demo: !!meta.demo,
      issuer: meta.issuer,
      ticker: meta.ticker,
      slug: meta.slug,
      filedDate: meta.filedDate,
      filingSource: meta.sourceUrl,
      status,
      summary:
        status === "not_final"
          ? `${review} ruling${review === 1 ? " is" : "s are"} under review by hand and not yet public; the other ${total - review} are published.`
          : status === "findings"
            ? `${findings} of ${total} rulings differ from, breach or no longer match what the filing says.`
            : `No ruling differs from the filing. ${counts?.holds ?? 0} of ${total} hold; ${counts?.cant_check ?? 0} could not be checked.`,
      rulings: counts ? { total, ...counts } : null,
      ruledAt: f?.rulings?.ruledAt ?? null,
      openNotices: notices.length,
      lastSeal: seal,
      links: { filing: `${SITE_URL}/filings/${meta.slug}`, rulings: `${SITE_URL}/api/rulings/${meta.slug}`, notices: `${SITE_URL}/api/notices`, seal: `${SITE_URL}/api/seal` },
      disclaimer: NOT_ADVICE,
    },
  };
}

/** One ruling by claim id, with its exhibits and the Merkle proof into the latest seal. */
export async function getRuling(claimId: string) {
  const slug = claimId.replace(/-c\d+$/, "");
  const f = await getFiling(slug);
  const r = f?.rulings?.rulings.find((x) => x.claimId === claimId);
  if (!f || !r) return null;
  const seal = await getSeal();
  const leaves = sealNodes(seal);
  const i = r.rulingHash ? leaves.indexOf(leafNode(r.rulingHash)) : -1;
  return {
    claimId: r.claimId,
    filing: { slug: f.meta.slug, issuer: f.meta.issuer, ticker: f.meta.ticker, mint: f.meta.mint },
    verdict: r.verdict,
    rule: r.rule,
    ruleVersion: r.ruleVersion,
    headline: r.headline,
    said: r.said,
    shows: r.shows,
    checkedAt: r.checkedAt,
    rulingHash: r.rulingHash ?? null,
    evidenceRoot: r.evidenceRoot ?? null,
    exhibits: (r.exhibits ?? []).map((e) => ({ source: e.source, label: e.label, url: e.url ?? null, explorer: e.explorer ?? null, sha256: e.sha256 ?? null, at: e.at })),
    seal: i >= 0 && seal ? { id: seal.id, root: seal.root, tx: seal.tx ?? null, cluster: seal.cluster, index: i, steps: proofFromNodes(leaves, i) } : null,
    page: `${SITE_URL}/filings/${f.meta.slug}`,
    disclaimer: NOT_ADVICE,
  };
}

export async function listNotices(opts: { slug?: string; mint?: string; status?: string }) {
  let n = await getNotices();
  if (opts.mint) {
    const m = (await getIndex()).find((x) => x.mint === opts.mint);
    n = m ? n.filter((x) => x.slug === m.slug) : [];
  }
  if (opts.slug) n = n.filter((x) => x.slug === opts.slug);
  if (opts.status) n = n.filter((x) => (x.underReview ? "under_review" : x.status ?? "open") === opts.status);
  return n.map((x) => apiView(x));
}

export async function getSealView(claimId?: string) {
  const s = await getSeal();
  if (!s) return null;
  const base = { id: s.id, root: s.root, count: s.count, memo: s.memo, cluster: s.cluster, tx: s.tx ?? null, at: s.at, explorer: s.tx ? `https://explorer.solana.com/tx/${s.tx}${s.cluster === "devnet" ? "?cluster=devnet" : ""}` : null, verify: `${SITE_URL}/docs#verify` };
  if (!claimId) return base;
  const nodes = sealNodes(s);
  const i = s.leaves.findIndex((l) => l.claimId === claimId); // a held leaf has no claim id: it cannot be asked for by id
  return { ...base, proof: i >= 0 ? { claimId, rulingHash: s.leaves[i].rulingHash, index: i, steps: proofFromNodes(nodes, i) } : null };
}
