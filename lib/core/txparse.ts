// Pure readers over one parsed transaction (getTransaction, encoding jsonParsed). No network:
// the verifiers and the tests feed them the same JSON the RPC returns.
import bs58 from "bs58";

export const STREAMFLOW_PROGRAM = "strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m";
const SQUADS_V4 = "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf";

/** What one transaction did to one holder's balance of one mint. */
export interface TxMovement {
  change: number; // signed change of the holder's balance of this mint
  counterparty: string | null; // the other owner with the largest opposite change (null for a burn)
  counterpartyAccount?: string | null; // that owner's token account in the tx (where the tokens landed)
  kind: "in" | "out" | "burn";
  burned: number; // tokens of this mint burned from the holder's token accounts
  absAfter: number | null; // the holder's balance in the accounts this tx touched, after it
  accountsTouched: string[]; // the holder's token accounts that appear in the tx
  via?: string; // e.g. "Streamflow Cancel", "Squads"
}

const keysOf = (tx: any): string[] => (tx?.transaction?.message?.accountKeys ?? []).map((k: any) => (typeof k === "string" ? k : k.pubkey));

/** Every parsed instruction, top level and inner. */
export function allInstructions(tx: any): any[] {
  return [...(tx?.transaction?.message?.instructions ?? []), ...(tx?.meta?.innerInstructions ?? []).flatMap((x: any) => x.instructions ?? [])];
}

/** Tokens of `mint` burned by the tx, optionally only from the given token accounts. */
export function burnedIn(tx: any, mint: string, decimals: number, fromAccounts?: string[]): number {
  let sum = 0;
  for (const ix of allInstructions(tx)) {
    const p = ix?.parsed;
    if (!p || !/^burn/.test(p.type ?? "") || p.info?.mint !== mint) continue;
    if (fromAccounts && !fromAccounts.includes(p.info.account)) continue;
    sum += p.info.tokenAmount ? Number(p.info.tokenAmount.uiAmountString) : Number(p.info.amount) / 10 ** decimals;
  }
  return sum;
}

/** Token accounts closed by the tx (closeAccount), with where the rent went. */
export function closedIn(tx: any): { account: string; destination: string; owner: string }[] {
  return allInstructions(tx)
    .filter((ix) => ix?.parsed?.type === "closeAccount")
    .map((ix) => ({ account: ix.parsed.info.account, destination: ix.parsed.info.destination, owner: ix.parsed.info.owner ?? ix.parsed.info.multisigOwner }));
}

const STRM_DISC: Record<string, string> = {
  "181ec828051c0777": "Create",
  e8dbdf29dbecdcbe: "Cancel",
  b712469c946da122: "Withdraw",
};

/** Streamflow instructions in the tx, by discriminator (the log line is the fallback). */
export function streamflowOps(tx: any): { op: string; data: Buffer | null; accounts: string[] }[] {
  const out: { op: string; data: Buffer | null; accounts: string[] }[] = [];
  for (const ix of allInstructions(tx)) {
    if (ix?.programId !== STREAMFLOW_PROGRAM || typeof ix.data !== "string") continue;
    let data: Buffer | null = null;
    try {
      data = Buffer.from(bs58.decode(ix.data));
    } catch {}
    const op = data && data.length >= 8 ? STRM_DISC[data.subarray(0, 8).toString("hex")] : undefined;
    out.push({ op: op ?? "instruction", data, accounts: (ix.accounts ?? []).map((k: any) => (typeof k === "string" ? k : k.pubkey)) });
  }
  if (out.some((o) => o.op === "instruction")) {
    // fall back on the program's own log lines
    const logs: string[] = tx?.meta?.logMessages ?? [];
    let inStrm = false;
    const names: string[] = [];
    for (const l of logs) {
      if (l.startsWith(`Program ${STREAMFLOW_PROGRAM} invoke`)) inStrm = true;
      else if (/^Program \S+ invoke/.test(l)) inStrm = false;
      const m = inStrm && l.match(/^Program log: Instruction: (\w+)/);
      if (m) names.push(m[1]);
    }
    let i = 0;
    for (const o of out) if (o.op === "instruction" && names[i]) o.op = names[i++];
  }
  return out;
}

export interface StreamflowSchedule {
  start: number; // unix seconds
  deposited: number; // raw units
  period: number; // seconds
  perPeriod: number; // raw units
  cliff: number;
  cliffAmount: number;
  cancelableBySender: boolean;
  name: string;
  end: number; // unix seconds when the last period vests
}

/** Decode Streamflow's Create instruction data (8-byte discriminator, then u64 fields). */
export function decodeStreamflowCreate(b: Buffer | null): StreamflowSchedule | null {
  if (!b || b.length < 126 || b.subarray(0, 8).toString("hex") !== "181ec828051c0777") return null;
  const u = (o: number) => Number(b.readBigUInt64LE(o));
  const start = u(8);
  const deposited = u(16);
  const period = u(24);
  const perPeriod = u(32);
  const cliff = u(40);
  const cliffAmount = u(48);
  if (!period || !perPeriod || start < 1.4e9 || start > 4.1e9) return null;
  const name = b
    .subarray(62, 126)
    .toString("utf8")
    .replace(/\0+$/g, "")
    .trim();
  const periods = Math.ceil((deposited - cliffAmount) / perPeriod);
  return { start, deposited, period, perPeriod, cliff, cliffAmount, cancelableBySender: b[56] === 1, name, end: Math.max(start, cliff) + periods * period };
}

/**
 * Streamflow Create's accounts, by position: 0 sender, 1 sender token account, 2 recipient,
 * 3 metadata, 4 escrow tokens, 5 recipient token account, 6 streamflow_treasury, … A stream whose
 * sender is also its recipient, or that its sender may cancel, is revocable by the issuer.
 */
export function streamflowParties(op: { accounts: string[] } | null | undefined): { sender: string; recipient: string; escrow: string | null; treasury: string | null } | null {
  const a = op?.accounts ?? [];
  if (a.length < 3) return null;
  return { sender: a[0], recipient: a[2], escrow: a[4] ?? null, treasury: a[6] ?? null };
}

/**
 * Every movement of `holder`'s balance of `mint` in one transaction (empty when it didn't
 * change). A drop matched by a burn instruction on the holder's own token accounts is a burn:
 * it has no counterparty, and is never read as tokens leaving for another wallet. A transaction
 * that both burns and transfers is split into a burn leg and a transfer leg.
 */
export function movementsOf(tx: any, holder: string, mint: string, decimals = 9): TxMovement[] {
  const meta = tx?.meta;
  if (!meta) return [];
  const keys = keysOf(tx);
  const pre = (meta.preTokenBalances ?? []).filter((b: any) => b.mint === mint);
  const post = (meta.postTokenBalances ?? []).filter((b: any) => b.mint === mint);
  const amt = (list: any[], owner: string) => list.filter((b) => b.owner === owner).reduce((x, b) => x + Number(b.uiTokenAmount?.uiAmountString ?? 0), 0);
  const change = amt(post, holder) - amt(pre, holder);
  if (Math.abs(change) < 1e-12) return [];
  const mine = [...pre, ...post].filter((b: any) => b.owner === holder).map((b: any) => keys[b.accountIndex]).filter(Boolean);
  const accountsTouched = [...new Set<string>(mine)];
  const burned = burnedIn(tx, mint, decimals, accountsTouched);
  const owners = new Set<string>([...pre, ...post].map((b: any) => b.owner));
  owners.delete(holder);
  let counterparty: string | null = null;
  let best = 0;
  for (const o of owners) {
    const g = amt(post, o) - amt(pre, o);
    if (Math.sign(g) === -Math.sign(change) && Math.abs(g) > best) {
      best = Math.abs(g);
      counterparty = o;
    }
  }
  let counterpartyAccount: string | null = null;
  if (counterparty) {
    const accs = [...pre, ...post].filter((b: any) => b.owner === counterparty);
    let bigger = -1;
    for (const b of accs) {
      const idx = b.accountIndex;
      const p0 = Number(pre.find((x: any) => x.accountIndex === idx)?.uiTokenAmount?.uiAmountString ?? 0);
      const p1 = Number(post.find((x: any) => x.accountIndex === idx)?.uiTokenAmount?.uiAmountString ?? 0);
      if (Math.abs(p1 - p0) > bigger) {
        bigger = Math.abs(p1 - p0);
        counterpartyAccount = keys[idx] ?? null;
      }
    }
  }
  const ops = streamflowOps(tx).map((o) => o.op);
  const squads = keys.includes(SQUADS_V4);
  const via = ops.length ? `Streamflow ${ops[0]}` : squads ? "Squads" : undefined;
  const absAfter = post.length || pre.length ? amt(post, holder) : null;
  const base = { burned, absAfter, accountsTouched, ...(via ? { via } : {}) };
  if (change < 0 && burned > 0 && burned >= -change * 0.99)
    return [{ change, counterparty: null, counterpartyAccount: null, kind: "burn", ...base }];
  if (change < 0 && burned > 0) {
    // part burned, part sent: two legs, burn first (the balance after the burn is not recorded)
    return [
      { change: -burned, counterparty: null, counterpartyAccount: null, kind: "burn", ...base, absAfter: null },
      { change: change + burned, counterparty, counterpartyAccount, kind: "out", ...base },
    ];
  }
  return [{ change, counterparty, counterpartyAccount, kind: change > 0 ? "in" : "out", ...base }];
}

/** One movement per transaction (the sum of its legs), for callers that want a single row. */
export function movementOf(tx: any, holder: string, mint: string, decimals = 9): TxMovement | null {
  const legs = movementsOf(tx, holder, mint, decimals);
  if (!legs.length) return null;
  if (legs.length === 1) return legs[0];
  const out = legs.find((l) => l.kind !== "burn")!;
  return { ...out, change: legs.reduce((s, l) => s + l.change, 0), absAfter: out.absAfter };
}

/** Program log instruction names in a tx, e.g. ["NewDistributor"] (for naming a program account). */
export function logInstructions(tx: any): string[] {
  const out: string[] = [];
  for (const l of (tx?.meta?.logMessages ?? []) as string[]) {
    const m = l.match(/^Program log: Instruction: (\w+)/);
    if (m) out.push(m[1]);
  }
  return out;
}

/** The balance of one token account (by address) before and after the tx, and its mint/owner. */
export function accountBalanceIn(tx: any, account: string): { mint: string; owner: string; pre: number; post: number } | null {
  const meta = tx?.meta;
  if (!meta) return null;
  const keys = keysOf(tx);
  const idx = keys.indexOf(account);
  if (idx < 0) return null;
  const pre = (meta.preTokenBalances ?? []).find((b: any) => b.accountIndex === idx);
  const post = (meta.postTokenBalances ?? []).find((b: any) => b.accountIndex === idx);
  const any = post ?? pre;
  if (!any) return null;
  return { mint: any.mint, owner: any.owner, pre: pre ? Number(pre.uiTokenAmount.uiAmountString) : 0, post: post ? Number(post.uiTokenAmount.uiAmountString) : 0 };
}

/** Owners whose balance of `mint` rose in the tx, largest first (where the tokens went). */
export function receiversIn(tx: any, mint: string, except: string[] = []): { owner: string; amount: number }[] {
  const meta = tx?.meta;
  if (!meta) return [];
  const pre = (meta.preTokenBalances ?? []).filter((b: any) => b.mint === mint);
  const post = (meta.postTokenBalances ?? []).filter((b: any) => b.mint === mint);
  const owners = new Set<string>([...pre, ...post].map((b: any) => b.owner));
  const out: { owner: string; amount: number }[] = [];
  for (const o of owners) {
    if (except.includes(o)) continue;
    const s = (l: any[]) => l.filter((b) => b.owner === o).reduce((x, b) => x + Number(b.uiTokenAmount?.uiAmountString ?? 0), 0);
    const g = s(post) - s(pre);
    if (g > 0) out.push({ owner: o, amount: g });
  }
  return out.sort((a, b) => b.amount - a.amount);
}
