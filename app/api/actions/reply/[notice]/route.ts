import { actionError, actionJson, actionOptions, validateAction } from "@/lib/actions";
import { STANCES, buildReplyTx, cleanReply, findNotice, isPubkey, isStance, memoText, siteUrl, type Stance } from "@/lib/server/reply";

export const dynamic = "force-dynamic";
export const maxDuration = 20;
export const OPTIONS = actionOptions;

// Issuers reply to a notice with one signature. GET is the card; POST {account} returns an unsigned
// DEVNET Memo transaction the issuer's wallet signs and pays for (a few thousandths of a cent of
// devnet SOL). links.next verifies the memo on chain and answers with a "recorded" card.
const ICON = () => `${siteUrl()}/blink-notice.png`;

export async function GET(_req: Request, ctx: { params: Promise<{ notice: string }> }) {
  const { notice } = await ctx.params;
  const f = await findNotice(notice);
  if (f.state === "missing") return actionError("No notice with that number.", 404);
  if (!f.n) return actionError("This notice is not public yet, so it cannot be answered here.", 404);
  const n = f.n;
  const href = (s: Stance) => `/api/actions/reply/${encodeURIComponent(n.id)}?stance=${s}`;
  const card = {
    type: "action",
    icon: ICON(),
    title: `Sworn notice ${n.id}: ${n.issuer} (${n.ticker})`,
    description: `${n.finding || n.shows || "A ruling differs from the filing."} Status: ${n.status ?? "open"}. Reply for the public record: your reply is signed with your wallet and written to Solana devnet as a memo that names this notice. Sworn cannot tell whose wallet it is unless the filing declares it, and says so next to the reply. ${notice.startsWith("D-") ? "This is Sworn's own demonstration notice." : ""}`.trim(),
    label: "Reply to this notice",
    links: {
      actions: [
        { type: "transaction", label: "Acknowledge", href: href("acknowledge") },
        { type: "transaction", label: "Dispute", href: href("dispute") },
        { type: "transaction", label: "Reply", href: `${href("comment")}&text={text}`, parameters: [{ name: "text", label: `Your reply, public (max 280 characters)`, type: "textarea", required: true, max: 280 }] },
      ],
    },
  };
  const bad = validateAction(card);
  if (bad.length) return actionError("Card failed its own check: " + bad[0], 500);
  return actionJson(card);
}

export async function POST(req: Request, ctx: { params: Promise<{ notice: string }> }) {
  const { notice } = await ctx.params;
  const u = new URL(req.url);
  let account: unknown;
  try {
    account = (await req.json())?.account;
  } catch {
    /* handled below */
  }
  if (typeof account !== "string" || !isPubkey(account)) return actionError("The request needs a valid Solana account.");
  const f = await findNotice(notice);
  if (!f.n) return actionError("No public notice with that number.", 404);
  const stance = u.searchParams.get("stance");
  if (!isStance(stance)) return actionError("Pick Acknowledge, Dispute or Reply.");
  const text = cleanReply(u.searchParams.get("text"));
  if (stance === "comment" && text.length < 3) return actionError("Write at least a few words for the public record.");
  try {
    const transaction = await buildReplyTx(account, f.n, stance, text);
    const next = new URLSearchParams({ stance, text });
    return actionJson({
      type: "transaction",
      transaction,
      message: `Signing a devnet memo: "${memoText(f.n, stance, text)}". It costs a few thousandths of a cent of devnet SOL and records your reply to notice ${f.n.id} for anyone to read.`,
      links: { next: { type: "post", href: `${siteUrl()}/api/actions/reply/${encodeURIComponent(f.n.id)}/done?${next.toString()}` } },
    });
  } catch (e) {
    return actionError(e instanceof Error ? e.message.slice(0, 160) : "Could not build the transaction. Try again.", 502);
  }
}
