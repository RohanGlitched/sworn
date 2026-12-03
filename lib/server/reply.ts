import "server-only";
// Issuer replies as a Solana Action (Blink). The issuer signs a devnet Memo that names the notice
// and carries the reply; no Sworn key signs anything, and a mainnet transaction is never built.
import { Connection, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { isPubkey } from "../core/address";
import { sha256Hex } from "../core/hash";
import type { Notice } from "../core/types";
import { getClaims, getNotices } from "./data";
import { SITE_URL } from "../../app/_lib/site";

export const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const STANCES = { acknowledge: "Acknowledge: we will correct the filing", dispute: "Dispute: the filing is right", comment: "Reply with a comment" } as const;
export type Stance = keyof typeof STANCES;
export const REPLY_MAX = 280;
export const MEMO_TAG = "sworn-reply/1";

export const devnetRpc = () => process.env.DEMO_RPC_URL || process.env.NOTARY_RPC_URL || "https://api.devnet.solana.com";
export const devnet = () => new Connection(devnetRpc(), "confirmed");
export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
export const cleanReply = (s: string | null | undefined) => (s || "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, REPLY_MAX);
export const isStance = (s: string | null): s is Stance => !!s && s in STANCES;
export { isPubkey };

export type Found = { state: "ok" | "closed"; n: Notice } | { state: "hidden" | "missing"; n?: undefined };

/** A notice an issuer may answer: public, and not under review. Under review, a notice is not shown at all. */
export async function findNotice(id: string): Promise<Found> {
  const n = (await getNotices()).find((x) => x.id === id);
  if (!n) return { state: "missing" };
  if (n.underReview) return { state: "hidden" };
  // a reply is welcome whatever the notice's status: an issuer may answer a withdrawn notice too
  return { state: "ok", n };
}

export function memoText(n: Notice, stance: Stance, text: string) {
  const head = `${MEMO_TAG} ${n.id} ${stance} h=${(n.rulingHash || "").slice(0, 12)}`;
  let t = text;
  // the Memo program takes at most 566 bytes; a reply in a wide script is cut to fit
  while (t && Buffer.byteLength(head + " | " + t) > 500) t = t.slice(0, -1);
  return t ? `${head} | ${t}` : head;
}

export async function buildReplyTx(account: string, n: Notice, stance: Stance, text: string) {
  const conn = devnet();
  const { blockhash } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: new PublicKey(account), recentBlockhash: blockhash });
  tx.add(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: new PublicKey(account), isSigner: true, isWritable: false }], data: Buffer.from(memoText(n, stance, text), "utf8") }));
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
}

/** Is this wallet one the filing itself names (a declared wallet, authority or multisig)? */
export async function declaredByFiling(n: Notice, account: string): Promise<boolean> {
  const c = await getClaims(n.filingId);
  return !!c?.kept.some((k) => k.values.address === account || (k.values.addresses ?? []).includes(account));
}

/** Read the reply back from devnet: signed by the account, a memo that names this notice. */
export async function verifyReply(n: Notice, account: string, signature: string) {
  const t = await devnet().getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  if (!t || t.meta?.err) return null;
  const signer = t.transaction.message.accountKeys.some((k) => k.signer && k.pubkey.toBase58() === account);
  const memo = t.transaction.message.instructions.map((i: any) => (i.program === "spl-memo" ? String(i.parsed) : "")).find((m: string) => m.startsWith(`${MEMO_TAG} ${n.id} `));
  if (!signer || !memo) return null;
  return { memo, slot: t.slot, blockTime: t.blockTime ?? null, hash: sha256Hex(memo) };
}

export const siteUrl = () => SITE_URL;
