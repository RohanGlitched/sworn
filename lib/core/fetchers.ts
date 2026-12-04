// Fetchers: the only place verifiers get evidence from. Each returns the parsed value
// plus the exhibit(s) that prove it. Memoised per examiner run by exact request.
import { PublicKey } from "@solana/web3.js";
import { cg, cgPaths, transferWindows, type CgResult, type TransferQuery } from "./cg";
import { BPF_UPGRADEABLE, markTxMissing, noteOldSig, txMissingRecently, getAccountOwner, getMint, getParsed, getSignatures, pagedSignatures, getTokenBalance, getTx, rpc, SQUADS_V4_PROGRAM, type MintInfo } from "./rpc";
import type { Exhibit } from "./types";
import { canonical, sha256Hex } from "./hash";
import { movementsOf, type TxMovement } from "./txparse";

export interface FetcherOpts {
  fresh?: boolean;
  /** RPC endpoint for this filing's cluster (devnet for the demonstration token). */
  rpcUrl?: string;
  /** Coingecko does not index devnet tokens: skip every Coingecko call. */
  noCg?: boolean;
}

export interface Movement extends Partial<Omit<TxMovement, "change" | "counterparty">> {
  at: string;
  tx: string;
  slot: number;
  change: number; // signed change of the holder's balance of this mint
  counterparty: string | null; // the other owner with the largest opposite change (null for a burn)
}

/**
 * `fresh` (the watcher re-reading right after a chain change) applies only to Coingecko's
 * current-state reads. A transfer or trade walk, a price history or a chart is never forced past
 * the cache: a busy wallet's walk is dozens of pages, and the months already read cannot change.
 */
export const freshAllowed = (path: string) => /\/onchain\/wallets\/[^/]+\/balances|\/supply_breakdown|\/top_holders|\/tokens\/[^/]+\/info|\/simple\/price|^\/coins\/[^/?]+\?/.test(path);

/**
 * Called each time a transfer-walk window has been read in full. The worker points it at its disk
 * caches: past windows are cached for a year, so flushing here makes each finished window a
 * checkpoint, and a filing stopped by its time limit resumes at the next unread window.
 */
let windowCheckpoint: (() => void) | null = null;
export const setWindowCheckpoint = (f: (() => void) | null) => {
  windowCheckpoint = f;
};

/** Transactions read at once when a wallet history is rebuilt (the gate in rpc.ts still spaces the calls). */
const TX_POOL = Number(process.env.SWORN_TX_POOL || 6);

export class Fetchers {
  private memo = new Map<string, Promise<any>>();
  constructor(public opts: FetcherOpts = {}) {}

  private once<T>(key: string, fn: () => Promise<T>): Promise<T> {
    if (!this.memo.has(key)) this.memo.set(key, fn());
    return this.memo.get(key)!;
  }
  private get url() {
    return this.opts.rpcUrl;
  }
  private cgOff(label: string, path: string): CgResult {
    return { ok: false, status: 0, data: null, error: "Coingecko does not index devnet tokens; this demonstration uses chain reads only.", exhibit: { source: "coingecko", label, url: path, at: new Date().toISOString() } };
  }
  private cgCall(key: string, path: string, label: string, fresh = this.opts.fresh): Promise<CgResult> {
    if (this.opts.noCg) return Promise.resolve(this.cgOff(label, path));
    return this.once(key, () => cg(path, label, { fresh: !!fresh && freshAllowed(path) }));
  }
  /** The wallet's Coingecko balances again, past the cache (one credit): used when a cached read disagrees with the chain. */
  cgBalancesFresh(addr: string) {
    if (this.opts.noCg) return Promise.resolve(this.cgOff("Wallet token balances", cgPaths.walletBalances(addr)));
    return this.once("balF:" + addr, () => cg(cgPaths.walletBalances(addr), "Wallet token balances (read again, past the cache)", { fresh: true }));
  }

  mint(mint: string): Promise<{ info: MintInfo | null; exhibit: Exhibit; error?: string }> {
    return this.once("mint:" + mint, async () => {
      const { info, r } = await getMint(mint, this.url);
      return { info, exhibit: { ...r.exhibit, label: "Mint account (supply, mint and freeze authority)" }, error: r.error };
    });
  }

  cgCoin(id: string) {
    return this.cgCall("coin:" + id, cgPaths.coin(id), "Coin record (supply, price)");
  }
  cgSupply(id: string) {
    return this.cgCall("supply:" + id, cgPaths.supplyBreakdown(id), "Supply breakdown (non-circulating wallets)");
  }
  cgTokenInfo(mint: string) {
    return this.cgCall("info:" + mint, cgPaths.tokenInfo(mint), "Onchain token info (authorities, holders)");
  }
  cgMarketChartRange(id: string, fromIso: string, days: number) {
    const from = Math.floor(Date.parse(fromIso + "T00:00:00Z") / 1000);
    return this.cgCall(`mcr:${id}:${from}:${days}`, cgPaths.marketChartRange(id, from, from + days * 86400), "Market chart over a range (price, market cap, volume)");
  }
  cgSimplePrice(ids: string[]) {
    return this.cgCall("sp:" + ids.join(","), cgPaths.simplePrice(ids), "USD prices");
  }
  cgExchangeVolume(id: string, days: number) {
    return this.cgCall(`exv:${id}:${days}`, cgPaths.exchangeVolumeChart(id, days), "Exchange volume chart (BTC per day)");
  }
  cgHistory(id: string, isoDate: string) {
    const [y, m, d] = isoDate.split("-");
    return this.cgCall("hist:" + id + isoDate, cgPaths.history(id, `${d}-${m}-${y}`), `Coin history on ${isoDate}`, false);
  }
  cgBalances(addr: string) {
    return this.cgCall("bal:" + addr, cgPaths.walletBalances(addr), "Wallet token balances");
  }
  cgTransfers(addr: string, q: TransferQuery) {
    return this.cgCall("xfer:" + addr + JSON.stringify(q), cgPaths.walletTransfers(addr, q), "Wallet token transfers");
  }
  cgTopHolders(mint: string) {
    return this.cgCall("top:" + mint, cgPaths.topHolders(mint), "Top holders");
  }
  cgTrades(mint: string) {
    return this.cgCall("trades:" + mint, cgPaths.tokenTrades(mint), "Latest trades of the token (24 h)");
  }

  /**
   * Every transfer of this token in [from, to], in 30-day windows (to clamped to today, UTC),
   * following Coingecko's cursor until a page comes back without one. Each window has its own
   * page budget (`perWindow`), under a global ceiling (`maxPages`), so one busy month can't
   * starve the others. `capped` is true when a budget stopped the walk: sums are then lower
   * bounds, and `windowsRead`/`windowsCapped` say how much was read.
   */
  cgTransfersAll(addr: string, q: { token: string; direction?: "in" | "out"; from: string; to: string }, perWindow = 10, maxPages = 80) {
    return this.once("xferAll:" + addr + JSON.stringify(q), async () => {
      const rows: any[] = [];
      const exhibits: Exhibit[] = [];
      // Every page read, in order: the first two stay as full exhibits, all of them are in the manifest.
      const manifest: NonNullable<Exhibit["manifest"]> = [];
      let pages = 0;
      let capped = false;
      let windowsRead = 0;
      let windowsCapped = 0;
      let error: string | undefined;
      const windows = transferWindows(q.from, q.to);
      for (const w of windows) {
        let cursor: string | undefined;
        let wp = 0;
        let full = true;
        do {
          if (pages >= maxPages || wp >= perWindow) {
            capped = true;
            full = false;
            break;
          }
          const r = await this.cgTransfers(addr, { token: q.token, direction: q.direction, from: w.from, to: w.to, cursor });
          pages++;
          wp++;
          manifest.push({ window: `${w.from}..${w.to}`, page: wp, at: r.exhibit.at, status: r.exhibit.status ?? null, sha256: r.exhibit.sha256 ?? null, cached: !!r.exhibit.cached, rows: r.ok ? (r.data?.data ?? []).length : 0 });
          if (!r.ok) {
            error = r.error;
            exhibits.push(r.exhibit);
            full = false;
            break;
          }
          const got = (r.data?.data ?? []).map((x: any) => x.attributes);
          rows.push(...got);
          if (got.length || exhibits.length < 2) exhibits.push(r.exhibit);
          cursor = r.data?.meta?.next_cursor ?? undefined;
        } while (cursor);
        if (full) {
          windowsRead++;
          windowCheckpoint?.(); // a finished window is a checkpoint: it is on disk before the next one starts
        } else if (!error) windowsCapped++;
        if (error || pages >= maxPages) break;
      }
      const seen = new Set<string>();
      const uniq = rows.filter((x) => {
        const k = x.tx_hash + "|" + x.direction + "|" + x.amount_raw + "|" + x.to_address;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      // The raw pages stay in the cache; the manifest commits to every one of them by hash.
      if (!error && manifest.length > exhibits.length) {
        const first = exhibits[0];
        const nWin = new Set(manifest.map((m) => m.window)).size;
        exhibits.unshift({
          source: "coingecko",
          label: "Every transfer page read (manifest of response hashes)",
          url: first?.url,
          at: manifest.map((m) => m.at).sort().pop() ?? new Date().toISOString(),
          sha256: sha256Hex(canonical(manifest)),
          excerpt: `${manifest.length} pages over ${nWin} window${nWin === 1 ? "" : "s"}, ${manifest.reduce((n, m) => n + m.rows, 0)} transfers; each page's response hash is listed in this exhibit's manifest. The first two pages are shown in full above.`,
          manifest,
        });
      }
      const asOf = manifest.map((m) => m.at).sort().pop() ?? null;
      return { ok: !error, rows: uniq, exhibits, asOf, pages, windows: windows.length, windowsRead, windowsCapped, capped: capped || (!!error && windowsRead < windows.length), error };
    });
  }

  /** Trades sent by a wallet for this token over [from, to] (≤ 30 days), every page up to `maxPages`. */
  cgWalletTrades(addr: string, q: { token: string; from: string; to: string }, maxPages = 5) {
    return this.once("wtrades:" + addr + JSON.stringify(q), async () => {
      if (this.opts.noCg) return { ok: false, rows: [] as any[], exhibits: [] as Exhibit[], capped: false, error: "Coingecko does not index devnet tokens." };
      const rows: any[] = [];
      const exhibits: Exhibit[] = [];
      let cursor: string | undefined;
      let pages = 0;
      let error: string | undefined;
      do {
        if (pages >= maxPages) break;
        const path = cgPaths.walletTrades(addr, { ...q, cursor });
        const r = await this.cgCall("wtr:" + path, path, "Trades sent by the wallet (Coingecko)");
        pages++;
        exhibits.push(r.exhibit);
        if (!r.ok) {
          error = r.error;
          break;
        }
        rows.push(...(r.data?.data ?? []).map((x: any) => x.attributes));
        cursor = r.data?.meta?.next_cursor ?? undefined;
      } while (cursor);
      return { ok: !error, rows, exhibits, capped: !!cursor, error };
    });
  }

  account(addr: string) {
    return this.once("acct:" + addr, async () => {
      const a = await getAccountOwner(addr, this.url);
      return { ...a, exhibit: { ...a.r.exhibit, label: "Account record (exists, owner program)" } };
    });
  }

  /** Parsed account (programs, programData, mints) or raw base64 data. */
  parsed(addr: string) {
    return this.once("parsed:" + addr, async () => {
      const r = await getParsed(addr, this.url);
      return { value: r.result?.value ?? null, exhibit: { ...r.exhibit, label: "Account data" }, error: r.error };
    });
  }

  /** Upgrade authority of an upgradeable program (null when immutable). */
  programAuthority(program: string) {
    return this.once("upg:" + program, async () => {
      const p = await this.parsed(program);
      const v = p.value;
      if (!v || v.owner !== BPF_UPGRADEABLE || !v.executable) return { isProgram: false, programData: null as string | null, authority: null as string | null, exhibits: [p.exhibit] };
      const pd = v.data?.parsed?.info?.programData as string | undefined;
      if (!pd) return { isProgram: true, programData: null, authority: null, exhibits: [p.exhibit] };
      const d = await this.parsed(pd);
      const auth = (d.value?.data?.parsed?.info?.authority as string | null | undefined) ?? null;
      return { isProgram: true, programData: pd, authority: auth, exhibits: [p.exhibit, { ...d.exhibit, label: "Program data account (upgrade authority)" }] };
    });
  }

  /** Raw account bytes (for finding a pubkey recorded in a program's account). */
  raw(addr: string) {
    return this.once("raw:" + addr, async () => {
      const r = await rpc<any>("getAccountInfo", [addr, { encoding: "base64" }], "Account bytes of " + addr.slice(0, 4), { url: this.url });
      const b64 = r.result?.value?.data?.[0];
      return { bytes: b64 ? Buffer.from(b64, "base64") : null, owner: (r.result?.value?.owner as string | undefined) ?? null, exhibit: { ...r.exhibit, label: "Account data (raw bytes)" }, slot: r.slot };
    });
  }

  tokenBalance(owner: string, mint: string) {
    return this.once("tb:" + owner + mint, async () => {
      const { bal, r } = await getTokenBalance(owner, mint, this.url);
      return { bal, exhibit: { ...r.exhibit, label: "Token accounts held by the wallet for this mint" }, error: r.error };
    });
  }

  /** Token account parsed directly (when a declared address is itself a token account). */
  tokenAccount(addr: string) {
    return this.once("ta:" + addr, async () => {
      const r = await rpc<any>("getAccountInfo", [addr, { encoding: "jsonParsed" }], "Token account " + addr, { url: this.url });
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
      const r = await getSignatures(addr, limit, undefined, this.url);
      return { sigs: (r.result ?? []) as { signature: string; blockTime: number | null; slot: number; err: unknown }[], exhibit: { ...r.exhibit, label: "Recent transactions of the token account" } };
    });
  }

  tx(sig: string) {
    return this.once("tx:" + sig, async () => {
      const r = await getTx(sig, this.url);
      return { tx: r.result, exhibit: { ...r.exhibit, label: "Transaction", explorer: `https://explorer.solana.com/tx/${sig}${this.url && /devnet/.test(this.url) ? "?cluster=devnet" : ""}` } };
    });
  }

  /**
   * Full movement history of `holder`'s balance of `mint`, oldest first: every signature on its
   * token accounts (paged to the end, newest first), each transaction's token-balance change for
   * the holder, with burns told apart from transfers (a transaction that does both gives two
   * legs). Token accounts the holder closed or replaced are found through the holder's own
   * signatures (the newest `ownerScan`), so they are not missing from the rebuild. Transactions
   * in the same slot keep their order in the block. A transaction the RPC doesn't return is asked
   * for again; if it still can't be read it is listed in `missing`, and the history is not
   * complete. Capped at `maxTx` transactions (then `capped` is true and older history is missing).
   */
  history(holder: string, mint: string, accounts: string[], maxTx = 1200, ownerScan = 1000) {
    return this.once("hist:" + holder + mint + ":" + maxTx, async () => {
      const exhibits: Exhibit[] = [];
      type Sig = { signature: string; blockTime: number | null; slot: number; err: unknown; ord?: number };
      const sigs: Sig[] = [];
      let capped = false;
      let ord = 0;
      const readAccount = async (acc: string, label: string) => {
        const pg = await pagedSignatures(acc, 25, this.url);
        if (pg.exhibit) exhibits.push({ ...pg.exhibit, label });
        if (!pg.ok || !pg.complete) capped = true; // a page we couldn't read, or the page cap: older history unknown
        const got: Sig[] = pg.sigs;
        // the RPC lists newest first, and within one slot by descending position in the block
        for (const g of got.reverse()) sigs.push({ ...g, ord: ord++ });
      };
      const known = new Set(accounts);
      for (const acc of accounts) await readAccount(acc, "Every signature on the wallet's token account");
      // Closed or replaced token accounts: the holder's own signatures name them in their balances.
      const closedFound: string[] = [];
      if (ownerScan > 0 && !accounts.includes(holder)) {
        const r = await getSignatures(holder, Math.min(1000, ownerScan), undefined, this.url);
        if (!r.ok) {
          // a failed read is never an empty history: the history is marked incomplete
          capped = true;
          exhibits.push({ ...r.exhibit, label: "The holder's own signatures (this read failed)" });
        }
        if (r.ok) {
          const seen = new Set(sigs.map((x) => x.signature));
          const own = ((r.result ?? []) as Sig[]).filter((x) => !x.err && !seen.has(x.signature));
          for (const x of own) noteOldSig(x.signature, x.blockTime);
          {
            let next = 0;
            const worker = async () => {
              while (next < own.length) await this.tx(own[next++].signature);
            };
            await Promise.all(Array.from({ length: Math.min(TX_POOL, own.length) }, worker));
          }
          for (const s of own) {
            const t = await this.tx(s.signature);
            const keys: string[] = (t.tx?.transaction?.message?.accountKeys ?? []).map((k: any) => (typeof k === "string" ? k : k.pubkey));
            for (const b of [...(t.tx?.meta?.preTokenBalances ?? []), ...(t.tx?.meta?.postTokenBalances ?? [])]) {
              const acc = keys[b.accountIndex];
              if (b.mint === mint && b.owner === holder && acc && !known.has(acc)) {
                known.add(acc);
                closedFound.push(acc);
              }
            }
          }
          exhibits.push({ ...r.exhibit, label: "The holder's own signatures (to find token accounts it closed or replaced)", excerpt: `${own.length} transactions read${closedFound.length ? `; ${closedFound.length} other token account${closedFound.length === 1 ? "" : "s"} of this mint found` : ""}` });
        }
        for (const acc of closedFound) await readAccount(acc, "Every signature on a token account the holder closed or replaced");
      }
      const uniq = [...new Map(sigs.filter((s) => !s.err).map((s) => [s.signature, s])).values()].sort((a, b) => a.slot - b.slot || (a.ord ?? 0) - (b.ord ?? 0));
      let use = uniq;
      if (uniq.length > maxTx) {
        capped = true;
        use = uniq.slice(-maxTx);
      }
      for (const x of use) noteOldSig(x.signature, x.blockTime);
      const decimals = (await this.mint(mint)).info?.decimals ?? 9;
      const moves: Movement[] = [];
      const missing: string[] = [];
      // Read the transactions a few at a time (the RPC gate keeps the rate under the public limit):
      // one after another, each waits out a full round trip and a long history takes several times longer.
      // `tx` is memoised, so the ordered pass below finds every answer already read.
      {
        let next = 0;
        const worker = async () => {
          while (next < use.length) {
            const s = use[next++];
            if (!txMissingRecently(s.signature)) await this.tx(s.signature);
          }
        };
        await Promise.all(Array.from({ length: Math.min(TX_POOL, use.length) }, worker));
      }
      for (const s of use) {
        if (txMissingRecently(s.signature)) {
          missing.push(s.signature); // asked for in the last hours and not returned: not asked again now
          continue;
        }
        let t = await this.tx(s.signature);
        for (let attempt = 1; !t.tx?.meta && attempt <= 3; attempt++) {
          await new Promise((r) => setTimeout(r, 600 * attempt));
          t = await this.txFresh(s.signature);
        }
        if (!t.tx?.meta) {
          markTxMissing(s.signature);
          missing.push(s.signature);
          continue;
        }
        for (const m of movementsOf(t.tx, holder, mint, decimals)) moves.push({ at: new Date((s.blockTime ?? 0) * 1000).toISOString(), tx: s.signature, slot: s.slot, ...m });
      }
      // Same slot, several transactions: chain them by the balances the chain recorded.
      for (let i = 1; i < moves.length; i++) {
        const a = moves[i - 1];
        const b = moves[i];
        if (a.slot !== b.slot || a.tx === b.tx || typeof a.absAfter !== "number" || typeof b.absAfter !== "number") continue;
        if (a.accountsTouched?.length !== 1 || b.accountsTouched?.length !== 1 || a.accountsTouched[0] !== b.accountsTouched[0]) continue;
        const fitsAB = Math.abs(a.absAfter + b.change - b.absAfter) < 1e-6 * Math.max(1, Math.abs(b.absAfter));
        const fitsBA = Math.abs(b.absAfter + a.change - a.absAfter) < 1e-6 * Math.max(1, Math.abs(a.absAfter));
        if (!fitsAB && fitsBA) {
          moves[i - 1] = b;
          moves[i] = a;
        }
      }
      exhibits.push({
        source: "solana-rpc",
        label: use.length === 1 ? "getTransaction, 1 call: token-balance change of the wallet" : `getTransaction, ${use.length} calls: token-balance change of the wallet in each`,
        method: "getTransaction",
        url: exhibits[0]?.url,
        at: new Date().toISOString(),
        excerpt: `${moves.length} balance changes${moves.some((m) => m.kind === "burn") ? ` (${moves.filter((m) => m.kind === "burn").length} burn${moves.filter((m) => m.kind === "burn").length === 1 ? "" : "s"})` : ""}${closedFound.length ? `, ${closedFound.length} closed or replaced token account${closedFound.length === 1 ? "" : "s"} included` : ""}${capped ? `; newest ${use.length} of ${uniq.length} read` : ""}${missing.length ? `; ${missing.length} could not be read` : ""}`,
      });
      return { moves, exhibits, capped, total: uniq.length, missing, closedAccounts: closedFound };
    });
  }

  /** A transaction read again, past the memo (after the RPC returned nothing). */
  txFresh(sig: string) {
    return (async () => {
      const r = await getTx(sig, this.url);
      const v = { tx: r.result, exhibit: { ...r.exhibit, label: "Transaction", explorer: `https://explorer.solana.com/tx/${sig}${this.url && /devnet/.test(this.url) ? "?cluster=devnet" : ""}` } };
      if (r.result) this.memo.set("tx:" + sig, Promise.resolve(v));
      return v;
    })();
  }

  /** Every signature of an address, oldest first (paged to the end, at most `maxPages` pages). */
  allSignatures(addr: string, maxPages = 10) {
    return this.once("allsig:" + addr, async () => {
      const pg = await pagedSignatures(addr, maxPages, this.url);
      const out = pg.sigs.slice();
      const complete = pg.ok && pg.complete;
      const exhibit: Exhibit | null = pg.exhibit ? { ...pg.exhibit, label: "Every signature of the address (its transaction history)" } : null;
      out.reverse();
      return { sigs: out, complete, exhibit: { ...(exhibit as Exhibit), excerpt: `${out.length} ${out.length === 1 ? "signature" : "signatures"}${complete ? "" : " (more not read)"}` } };
    });
  }
}

/** Squads v4 vault PDA of a multisig account. */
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
