import { getFiling, getSeal } from "@/lib/server/data";
import { leafNode, proofFromNodes, sealNodes } from "@/lib/core/hash";

// Read on every request, like /api/seal: the rulings and the seal their proofs cite are read together, so "Verify in your
// browser" never checks a ruling against a seal older or newer than it (a cached copy lagged the seal by hours).
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const f = await getFiling(slug);
  if (!f || !f.rulings) return Response.json({ error: "No ruling for that filing. List filings at /api/rulings." }, { status: 404 });
  const seal = await getSeal();
  const nodes = sealNodes(seal);
  // held rows are not listed: the API says only how many claims are held for hand-check
  const heldForHandCheck = f.rulings.rulings.filter((r) => r.verdict === "under_review").length;
  const rulings = f.rulings.rulings.filter((r) => r.verdict !== "under_review").map((r) => {
    const i = r.rulingHash ? nodes.indexOf(leafNode(r.rulingHash)) : -1;
    return { ...r, proof: i >= 0 ? { sealId: seal!.id, index: i, steps: proofFromNodes(nodes, i) } : null };
  });
  return Response.json(
    { filing: f.meta, ruledAt: f.rulings.ruledAt, counts: f.rulings.counts, heldForHandCheck, seal: seal ? { id: seal.id, root: seal.root, tx: seal.tx, cluster: seal.cluster, memo: seal.memo } : null, rulings, struck: f.rulings.struck },
    { headers: { "cache-control": "no-store" } },
  );
}
