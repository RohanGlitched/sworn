import { getFiling, getRegister, getSeal } from "@/lib/server/data";
import { merkleProof } from "@/lib/core/hash";

export async function generateStaticParams() {
  return (await getRegister()).rows.map((r) => ({ slug: r.meta.slug }));
}

export const revalidate = 60;

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const f = await getFiling(slug);
  if (!f || !f.rulings) return Response.json({ error: "No ruling for that filing. List filings at /api/rulings." }, { status: 404 });
  const seal = await getSeal();
  const leaves = seal?.leaves.map((l) => l.rulingHash) ?? [];
  // held rows are not listed: the API says only how many claims are held for hand-check
  const heldForHandCheck = f.rulings.rulings.filter((r) => r.verdict === "under_review").length;
  const rulings = f.rulings.rulings.filter((r) => r.verdict !== "under_review").map((r) => {
    const i = r.rulingHash ? leaves.indexOf(r.rulingHash) : -1;
    // a withheld row carries no rule code and no rule version: either would say what the finding is about
    if (r.verdict === "under_review") {
      const { rule: _rule, ruleVersion: _rv, ...rest } = r as any;
      return { ...rest, proof: i >= 0 ? { sealId: seal!.id, index: i, steps: merkleProof(leaves, i) } : null };
    }
    return { ...r, proof: i >= 0 ? { sealId: seal!.id, index: i, steps: merkleProof(leaves, i) } : null };
  });
  return Response.json(
    { filing: f.meta, ruledAt: f.rulings.ruledAt, counts: f.rulings.counts, heldForHandCheck, seal: seal ? { id: seal.id, root: seal.root, tx: seal.tx, cluster: seal.cluster, memo: seal.memo } : null, rulings, struck: f.rulings.struck },
    { headers: { "cache-control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300" } },
  );
}
