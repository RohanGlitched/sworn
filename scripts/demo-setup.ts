// One-time setup of Sworn's demonstration token on Solana DEVNET (never mainnet):
// a Token-2022 mint with on-mint metadata, five wallets held by Sworn's own keys, one mint
// of 1,000,000,000 EXHBT split as the demonstration filing says, then the mint authority is
// revoked. The devnet notary pays every fee and rent. Re-running skips finished steps.
//   npx tsx scripts/demo-setup.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  AuthorityType,
  ExtensionType,
  LENGTH_SIZE,
  TOKEN_2022_PROGRAM_ID,
  TYPE_SIZE,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMetadataPointerInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  createSetAuthorityInstruction,
  getAssociatedTokenAddressSync,
  getMint,
  getMintLen,
} from "@solana/spl-token";
import { createInitializeInstruction, pack, type TokenMetadata } from "@solana/spl-token-metadata";
import { loadEnv } from "../lib/core/env";
import { loadNotary, notaryCluster } from "../worker/notary";

loadEnv();
notaryCluster(); // throws unless devnet

const DIR = path.join(os.homedir(), ".long-tail", "sworn", "demo");
const DECIMALS = 6;
const UNIT = 10n ** BigInt(DECIMALS);
export const DEMO_WALLETS = ["treasury", "team", "mm", "reserve", "exchange"] as const;
const SPLIT: Record<string, bigint> = { treasury: 600_000_000n, team: 250_000_000n, mm: 10_000_000n, reserve: 140_000_000n, exchange: 0n };

function key(name: string): Keypair {
  mkdirSync(DIR, { recursive: true });
  const p = path.join(DIR, `${name}.json`);
  if (existsSync(p)) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(p, "utf8"))));
  const kp = Keypair.generate();
  writeFileSync(p, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
}

async function main() {
  const conn = new Connection(process.env.NOTARY_RPC_URL || "https://api.devnet.solana.com", "confirmed");
  const payer = loadNotary();
  const mintKp = key("mint");
  const mint = mintKp.publicKey;
  const wallets = Object.fromEntries(DEMO_WALLETS.map((w) => [w, key(w).publicKey])) as Record<string, PublicKey>;
  const atas = Object.fromEntries(DEMO_WALLETS.map((w) => [w, getAssociatedTokenAddressSync(mint, wallets[w], false, TOKEN_2022_PROGRAM_ID)])) as Record<string, PublicKey>;
  const site = (process.env.SITE_URL || "https://sworn-three.vercel.app").replace(/\/$/, "");
  const txs: Record<string, string> = {};
  const outFile = path.join(process.cwd(), "data", "public", "demo", "token.json");
  const prev = existsSync(outFile) ? JSON.parse(readFileSync(outFile, "utf8")) : null;
  Object.assign(txs, prev?.setupTxs ?? {});

  const meta: TokenMetadata = {
    mint,
    updateAuthority: payer.publicKey,
    name: "Sworn Demonstration Exhibit",
    symbol: "EXHBT",
    uri: `${site}/demo-token.json`,
    additionalMetadata: [["notice", "Demonstration token on Solana devnet. No market, no value."]],
  };

  // 1. mint with metadata pointer + metadata
  if (!(await conn.getAccountInfo(mint))) {
    const mintLen = getMintLen([ExtensionType.MetadataPointer]);
    const metaLen = TYPE_SIZE + LENGTH_SIZE + pack(meta).length;
    const lamports = await conn.getMinimumBalanceForRentExemption(mintLen + metaLen);
    const tx = new Transaction().add(
      SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: mint, space: mintLen, lamports, programId: TOKEN_2022_PROGRAM_ID }),
      createInitializeMetadataPointerInstruction(mint, payer.publicKey, mint, TOKEN_2022_PROGRAM_ID),
      createInitializeMint2Instruction(mint, DECIMALS, payer.publicKey, null, TOKEN_2022_PROGRAM_ID),
      createInitializeInstruction({ programId: TOKEN_2022_PROGRAM_ID, metadata: mint, updateAuthority: payer.publicKey, mint, mintAuthority: payer.publicKey, name: meta.name, symbol: meta.symbol, uri: meta.uri }),
    );
    txs.createMint = await sendAndConfirmTransaction(conn, tx, [payer, mintKp], { commitment: "confirmed" });
    console.log("mint created", mint.toBase58(), txs.createMint);
  }

  // 2. token accounts + the single mint
  const info = await getMint(conn, mint, "confirmed", TOKEN_2022_PROGRAM_ID);
  if (info.mintAuthority) {
    if (info.supply === 0n) {
      const tx = new Transaction();
      for (const w of DEMO_WALLETS) tx.add(createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, atas[w], wallets[w], mint, TOKEN_2022_PROGRAM_ID));
      for (const w of DEMO_WALLETS) if (SPLIT[w] > 0n) tx.add(createMintToInstruction(mint, atas[w], payer.publicKey, SPLIT[w] * UNIT, [], TOKEN_2022_PROGRAM_ID));
      txs.mintTo = await sendAndConfirmTransaction(conn, tx, [payer], { commitment: "confirmed" });
      console.log("minted 1,000,000,000 EXHBT", txs.mintTo);
    }
    // 3. revoke the mint authority (freeze authority was never set)
    const tx = new Transaction().add(createSetAuthorityInstruction(mint, payer.publicKey, AuthorityType.MintTokens, null, [], TOKEN_2022_PROGRAM_ID));
    txs.revokeMint = await sendAndConfirmTransaction(conn, tx, [payer], { commitment: "confirmed" });
    console.log("mint authority revoked", txs.revokeMint);
  }

  const after = await getMint(conn, mint, "confirmed", TOKEN_2022_PROGRAM_ID);
  const out = {
    cluster: "devnet",
    label: "Demonstration token written and held by Sworn on Solana devnet. Not a real issuer, no market, no value.",
    mint: mint.toBase58(),
    program: TOKEN_2022_PROGRAM_ID.toBase58(),
    decimals: DECIMALS,
    supply: Number(after.supply / UNIT),
    mintAuthority: after.mintAuthority?.toBase58() ?? null,
    freezeAuthority: after.freezeAuthority?.toBase58() ?? null,
    feePayer: payer.publicKey.toBase58(),
    wallets: Object.fromEntries(DEMO_WALLETS.map((w) => [w, { owner: wallets[w].toBase58(), tokenAccount: atas[w].toBase58(), initial: Number(SPLIT[w]) }])),
    setupTxs: txs,
    createdAt: prev?.createdAt ?? new Date().toISOString(),
  };
  mkdirSync(path.dirname(outFile), { recursive: true });
  writeFileSync(outFile, JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify(out, null, 1));
  console.log("notary balance", (await conn.getBalance(payer.publicKey)) / 1e9, "SOL (devnet)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
