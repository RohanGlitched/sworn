// notary: seals rulings on Solana with the Memo program. DEVNET ONLY for now
// (the user approved devnet only; mainnet is a config switch that is blocked in code).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction, ComputeBudgetProgram } from "@solana/web3.js";
import { leafNode, merkleRoot } from "../lib/core/hash";
import type { FilingMeta, Notice, RulingSet, Seal } from "../lib/core/types";
import { log, store, totals } from "./context";
import { currentGate, ensureHeldSalt, ensurePublicIds, publishSet, readFull, readFullSeal, writeSeal } from "./publish";

export const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export function notaryCluster(): "devnet" {
  const c = process.env.NOTARY_CLUSTER || "devnet";
  if (c !== "devnet") throw new Error("Only devnet attestations are allowed in this phase (NOTARY_CLUSTER=" + c + ").");
  return "devnet";
}

/**
 * The notary signs only when NOTARY_ENABLED=1 (set on the worker VM). A key file lying around on
 * a developer machine, or a clone following the README's keyless path, never signs by default.
 */
export function notaryEnabled(): boolean {
  return process.env.NOTARY_ENABLED === "1";
}

export function notaryKeyPath(): string {
  return process.env.NOTARY_KEYPAIR_PATH || path.join(os.homedir(), ".long-tail", "sworn", "notary-devnet.json");
}

export function loadNotary(): Keypair {
  if (!notaryEnabled()) throw new Error("The notary is disabled: set NOTARY_ENABLED=1 to sign devnet memos.");
  const p = notaryKeyPath();
  if (!existsSync(p)) {
    mkdirSync(path.dirname(p), { recursive: true });
    const kp = Keypair.generate();
    writeFileSync(p, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
    console.log("generated devnet notary key at", p, "pubkey", kp.publicKey.toBase58());
    return kp;
  }
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(p, "utf8"))));
}

function connection() {
  notaryCluster();
  return new Connection(process.env.NOTARY_RPC_URL || "https://api.devnet.solana.com", "confirmed");
}

export async function ensureFunded(kp: Keypair, conn = connection()) {
  const bal = await conn.getBalance(kp.publicKey);
  if (bal >= 0.01 * LAMPORTS_PER_SOL) return bal;
  try {
    const sig = await conn.requestAirdrop(kp.publicKey, 1 * LAMPORTS_PER_SOL);
    await conn.confirmTransaction(sig, "confirmed");
    await log({ actor: "notary", action: "funded the devnet notary by airdrop", reason: "notary balance below 0.01 SOL", outputs: `1 SOL to ${kp.publicKey.toBase58()} (devnet), tx ${sig}` });
  } catch (e) {
    await log({ actor: "notary", action: "devnet airdrop failed", reason: "notary balance below 0.01 SOL", outputs: (e as Error).message.slice(0, 200) });
  }
  return conn.getBalance(kp.publicKey);
}

export async function sendMemo(memo: string): Promise<{ tx: string; slot: number; signer: string; fee: number }> {
  if (!notaryEnabled()) throw new Error("The notary is disabled: set NOTARY_ENABLED=1 to sign devnet memos.");
  const conn = connection();
  const kp = loadNotary();
  const bal = await ensureFunded(kp, conn);
  if (bal < 10_000) throw new Error(`Devnet notary ${kp.publicKey.toBase58()} has no SOL (airdrop failed). Fund it at faucet.solana.com.`);
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 60_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000 }),
    new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(memo, "utf8") }),
  );
  // a devnet confirmation that never arrives must not hold a seal (and the lane behind it) forever
  const sig = await Promise.race([
    sendAndConfirmTransaction(conn, tx, [kp], { commitment: "confirmed" }),
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error("Devnet did not confirm the memo within 90 s.")), 90_000).unref()),
  ]);
  const st = await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  const fee = st?.meta?.fee ?? 0;
  totals.lamports += fee;
  return { tx: sig, slot: st?.slot ?? 0, signer: kp.publicKey.toBase58(), fee };
}

/**
 * One seal id per root: S-<epoch hour> for the first root sealed in an hour, S-<epoch hour>-2,
 * -3 … for later roots in the same hour. An id never names two roots.
 */
export async function sealIdFor(root: string, now = Date.now()): Promise<string> {
  const epochHour = Math.floor(now / 3600_000);
  for (let n = 1; n < 100; n++) {
    const id = n === 1 ? `S-${epochHour}` : `S-${epochHour}-${n}`;
    const s = await store.readJSON<Seal>("public", `seals/${id}.json`);
    if (!s || s.root === root) return id;
  }
  return `S-${epochHour}-${root.slice(0, 8)}`;
}

/**
 * Seal the register and publish it in one step. The run's rulings wait in the state area
 * (staged) while the memo is sent; once it confirms, each staged set goes live with the seal,
 * so a published ruling is always a leaf of the published seal. If the memo fails, the sets are
 * published unsealed and say so, and the next run seals them.
 */
export async function sealChanged() {
  await ensureHeldSalt();
  await ensurePublicIds();
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  const staged = new Set((await store.readJSON<string[]>("state", "staged/index.json")) ?? []);
  const leaves: { claimId: string; rulingHash: string; filingId: string }[] = [];
  const sets: { set: RulingSet; staged: boolean }[] = [];
  for (const m of index) {
    const st = staged.has(m.filingId) ? await store.readJSON<RulingSet>("state", `staged/rulings/${m.filingId}.json`) : null;
    const s = st ?? (await readFull(m.filingId));
    if (!s) continue;
    sets.push({ set: s, staged: !!st });
    for (const r of s.rulings) if (r.rulingHash) leaves.push({ claimId: r.claimId, rulingHash: r.rulingHash, filingId: m.filingId });
  }
  // ordered by leaf hash, not claim id: a held leaf's position must not say which claim it is
  leaves.sort((a, b) => (leafNode(a.rulingHash) < leafNode(b.rulingHash) ? -1 : 1));
  const root = merkleRoot(leaves.map((l) => l.rulingHash));
  // the last seal with every leaf open (the public one hides held leaves): state copy
  const last = await readFullSeal("latest");
  const gate = await currentGate(sets.map((x) => x.set));
  let seal: Seal;
  if (last && last.root === root && last.tx) {
    seal = last;
    await log({ actor: "notary", action: "nothing to seal", reason: "notary.batch: no ruling's content changed since the last seal", outputs: `root ${root.slice(0, 16)}… already sealed in ${last.tx}` });
  } else {
    const id = await sealIdFor(root);
    // chained: each root memo names the root of the seal before it (first 16 hex), so a seal cannot be
    // dropped or reordered unnoticed. The first seal of a chain has no prev.
    const prev = last?.root && last.root !== root ? `:prev:${last.root.slice(0, 16)}` : "";
    const memo = `sworn:v1:root:${root}:${leaves.length}:${id.slice(2)}${prev}`;
    seal = { id, root, count: leaves.length, leaves: leaves.map(({ claimId, rulingHash }) => ({ claimId, rulingHash })), memo, cluster: "devnet", at: new Date().toISOString() };
    try {
      if (!notaryEnabled()) throw new Error("notary disabled (NOTARY_ENABLED is not 1): nothing was signed");
      const r = await sendMemo(memo);
      seal.tx = r.tx;
      seal.slot = r.slot;
      seal.signer = r.signer;
      await log({ actor: "notary", action: "sealed the register on Solana devnet", reason: "notary.batch: rulings changed since the last seal", outputs: `${leaves.length} rulings, root ${root.slice(0, 16)}…, memo tx ${r.tx}`, cost: { lamports: r.fee } });
    } catch (e) {
      seal.error = (e as Error).message;
      await log({ actor: "notary", action: "seal failed; publishing unsealed, will retry next hour", reason: "notary.batch", outputs: seal.error.slice(0, 200) });
    }
    if (notaryEnabled()) await writeSeal(seal.id, seal, gate);
  }
  // publish: staged sets go live with the seal; live sets get the new seal reference. Every set
  // goes out through the publication gate (a ruling that asks for an explanation shows only
  // "Under review" until its notice is checked by hand).
  for (const { set: s, staged: wasStaged } of sets) {
    if (!wasStaged && !seal.tx) continue;
    s.seal = seal.tx ? { sealId: seal.id, tx: seal.tx, cluster: "devnet", root } : null;
    await publishSet(s, { history: wasStaged, gate });
  }
  if (notaryEnabled() && (seal.tx || !last?.tx)) await writeSeal("latest", seal, gate);
  if (staged.size) await store.writeJSON("state", "staged/index.json", []);
  return seal;
}

/**
 * Seal one notice at once (not at the next hourly root): memo sworn:v1:notice:<id>:<rulingHash>.
 * A withdrawal is sealed the same way: sworn:v1:withdraw:<id>:<sha256(reason)>.
 */
export async function sealNotice(n: Notice, kind: "notice" | "withdraw" = "notice") {
  if (!notaryEnabled()) return null;
  const { createHash } = await import("node:crypto");
  const memo = kind === "notice" ? `sworn:v1:notice:${n.id}:${n.rulingHash}` : `sworn:v1:withdraw:${n.id}:${createHash("sha256").update(n.withdrawnReason ?? "").digest("hex").slice(0, 32)}`;
  try {
    const r = await sendMemo(memo);
    const seal = { tx: r.tx, cluster: "devnet", memo, at: new Date().toISOString() };
    if (kind === "notice") n.seal = seal;
    else n.withdrawalSeal = seal;
    await log({ actor: "notary", action: kind === "notice" ? `sealed notice ${n.id} on Solana devnet` : `sealed the withdrawal of ${n.id} on Solana devnet`, reason: "notary.notice: every notice and every withdrawal is sealed when it is filed", subject: n.claimId, outputs: `memo tx ${r.tx}`, cost: { lamports: r.fee } });
    return seal;
  } catch (e) {
    await log({ actor: "notary", action: `seal of ${n.id} failed; the hourly root will cover it`, reason: "notary.notice", subject: n.claimId, outputs: (e as Error).message.slice(0, 200) });
    return null;
  }
}

/** Seal every notice, withdrawal and cure that has no seal yet, in one partition (real by default). */
export async function sealNotices(opts: { only?: string[]; demo?: boolean } = {}) {
  const { readNotices, writeNotices } = await import("./crier");
  const demo = !!opts.demo;
  const all = await readNotices(demo);
  let n = 0;
  for (const x of all) {
    if (opts.only && !opts.only.includes(x.slug)) continue;
    if (!x.seal?.tx && x.rulingHash && (await sealNotice(x, "notice"))) n++;
    if ((x.status === "withdrawn" || x.status === "cured") && !x.withdrawalSeal?.tx && (await sealNotice(x, "withdraw"))) n++;
  }
  if (n) await writeNotices(demo, all);
  return { sealed: n, all };
}
