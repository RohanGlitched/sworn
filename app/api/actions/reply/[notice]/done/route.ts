import { actionError, actionJson, actionOptions } from "@/lib/actions";
import { declaredByFiling, explorerAddr, explorerTx, findNotice, isPubkey, siteUrl, verifyReply } from "@/lib/server/reply";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const OPTIONS = actionOptions;

// links.next of the reply action: read the memo back from devnet and say what was recorded and
// who signed it, including whether the signer is a wallet the filing itself names.
export async function POST(req: Request, ctx: { params: Promise<{ notice: string }> }) {
  const { notice } = await ctx.params;
  let b: any = {};
  try {
    b = await req.json();
  } catch {
    /* handled below */
  }
  if (typeof b.account !== "string" || !isPubkey(b.account) || typeof b.signature !== "string" || b.signature.length < 80) return actionError("The request needs an account and a signature.");
  const f = await findNotice(notice);
  if (!f.n) return actionError("No public notice with that number.", 404);
  let v = null;
  for (let i = 0; i < 4 && !v; i++) {
    v = await verifyReply(f.n, b.account, b.signature).catch(() => null);
    if (!v) await new Promise((r) => setTimeout(r, 2000));
  }
  if (!v) return actionError("Could not find that signature on devnet yet. If it was sent, open the link in Explorer and try again.", 404);
  const declared = await declaredByFiling(f.n, b.account);
  return actionJson({
    type: "completed",
    icon: `${siteUrl()}/blink-notice.png`,
    title: `Reply recorded on notice ${f.n.id}`,
    description: `Signed by ${b.account}${declared ? ", a wallet this filing names" : ", a wallet this filing does not name (Sworn cannot tell it is the issuer)"}. On devnet: ${explorerTx(b.signature)}. Memo: ${v.memo}`,
    label: "Recorded",
  });
}
