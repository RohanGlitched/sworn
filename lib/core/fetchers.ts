// Fetchers: the only place verifiers get evidence from. Each returns the parsed value
// plus the exhibit(s) that prove it. Memoised per examiner run by exact request.
import { PublicKey } from "@solana/web3.js";
import { cg, cgPaths, type CgResult } from "./cg";
import { getAccountOwner, getMint, getSignatures, getTokenBalance, getTx, rpc, SQUADS_V4_PROGRAM, type MintInfo } from "./rpc";
import type { Exhibit } from "./types";

export class Fetchers {
  private memo = new Map<string, Promise<any>>();
  constructor(public opts: { fresh?: boolean } = {}) {}

  private once<T>(key: string, fn: () => Promise<T>): Promise<T> {
    if (!this.memo.has(key)) this.memo.set(key, fn());
    return this.memo.get(key)!;
  }

  mint(mint: string): Promise<{ info: MintInfo | null; exhibit: Exhibit; error?: string }> {
    return this.once("mint:" + mint, async () => {
      const { info, r } = await getMint(mint);
      return { info, exhibit: { ...r.exhibit, label: "Mint account (supply, mint and freeze authority)" }, error: r.error };
    });
  }

  cgCoin(id: string): Promise<CgResult> {
    return this.once("coin:" + id, () => cg(cgPaths.coin(id), "Coin record (supply, price)", { fresh: this.opts.fresh }));
  }
  cgSupply(id: string): Promise<CgResult> {
    return this.once("supply:" + id, () => cg(cgPaths.supplyBreakdown(id), "Supply breakdown", { fresh: this.opts.fresh }));
  }
  cgTokenInfo(mint: string): Promise<CgResult> {
    return this.once("info:" + mint, () => cg(cgPaths.tokenInfo(mint), "Onchain token info (authorities, holders)", { fresh: this.opts.fresh }));
  }
  cgHistory(id: string, isoDate: string): Promise<CgResult> {
    const [y, m, d] = isoDate.split("-");
    return this.once("hist:" + id + isoDate, () => cg(cgPaths.history(id, `${d}-${m}-${y}`), `Coin history on ${isoDate}`));
  }
  cgBalances(addr: string): Promise<CgResult> {
    return this.once("bal:" + addr, () => cg(cgPaths.walletBalances(addr), "Wallet token balances", { fresh: this.opts.fresh }));
  }
  cgTransfers(addr: string, q: { token?: string; direction?: "in" | "out"; from?: string; to?: string }): Promise<CgResult> {
    return this.once("xfer:" + addr + JSON.stringify(q), () => cg(cgPaths.walletTransfers(addr, q), "Wallet token transfers", { fresh: this.opts.fresh }));
  }
  cgTopHolders(mint: string): Promise<CgResult> {
    return this.once("top:" + mint, () => cg(cgPaths.topHolders(mint), "Top holders", { fresh: this.opts.fresh }));
  }

  account(addr: string) {
    return this.once("acct:" + addr, async () => {
      const a = await getAccountOwner(addr);
      return { ...a, exhibit: { ...a.r.exhibit, label: "Account record (exists, owner program)" } };
    });
  }

  tokenBalance(owner: string, mint: string) {
    return this.once("tb:" + owner + mint, async () => {
      const { bal, r } = await getTokenBalance(owner, mint);
      return { bal, exhibit: { ...r.exhibit, label: "Token accounts held by the wallet for this mint" }, error: r.error };
    });
  }

  /** Token account parsed directly (when a declared address is itself a token account). */
  tokenAccount(addr: string) {
    return this.once("ta:" + addr, async () => {
      const r = await rpc<any>("getAccountInfo", [addr, { encoding: "jsonParsed" }], "Token account " + addr);
      const p = r.result?.value?.data?.parsed;
      const info = p?.type === "account" ? p.info : null;
      return {
        info: info ? { mint: info.mint as string, owner: info.owner as string, amount: Number(info.tokenAmount.uiAmountString) } : null,
        exhibit: { ...r.exhibit, label: "Token account (mint, owner, amount)" },
      };
    });
  }

  signatures(addr: string, limit = 25) {
    return this.once("sig:" + addr + limit, async () => {
      const r = await getSignatures(addr, limit);
      return { sigs: (r.result ?? []) as { signature: string; blockTime: number | null; slot: number; err: unknown }[], exhibit: { ...r.exhibit, label: "Recent transactions of the token account" } };
    });
  }

  tx(sig: string) {
    return this.once("tx:" + sig, async () => {
      const r = await getTx(sig);
      return { tx: r.result, exhibit: { ...r.exhibit, label: "Transaction", explorer: `https://explorer.solana.com/tx/${sig}` } };
    });
  }
}

/** Squads v4 vault PDA (index 0) of a multisig account. */
export function squadsVault(multisig: string, index = 0): string {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("multisig"), new PublicKey(multisig).toBuffer(), Buffer.from("vault"), Buffer.from([index])],
    new PublicKey(SQUADS_V4_PROGRAM),
  );
  return pda.toBase58();
}

/** Decode a Squads v4 multisig account's threshold and member count. */
export function decodeSquadsMultisig(base64: string): { threshold: number; members: number; voters: number } | null {
  try {
    const b = Buffer.from(base64, "base64");
    let o = 8 + 32 + 32; // discriminator, create_key, config_authority
    const threshold = b.readUInt16LE(o);
    o += 2 + 4 + 8 + 8; // threshold, time_lock, transaction_index, stale_transaction_index
    const hasRent = b.readUInt8(o);
    o += 1 + (hasRent ? 32 : 0);
    o += 1; // bump
    const members = b.readUInt32LE(o);
    o += 4;
    if (members > 100 || threshold > members) return null;
    let voters = 0;
    for (let i = 0; i < members; i++) {
      const mask = b.readUInt8(o + i * 33 + 32); // Permissions: Initiate 1, Vote 2, Execute 4
      if (mask & 2) voters++;
    }
    return { threshold, members, voters };
  } catch {
    return null;
  }
}
