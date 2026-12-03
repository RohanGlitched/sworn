// End-to-end proof of the issuer-reply Blink with an EXTERNAL signer, on DEVNET, against a running site.
//   1. a fresh keypair (not a Sworn key) is funded 0.003 devnet SOL by the notary's devnet key;
//   2. GET the card, check headers and the card; POST {account}; sign with the fresh key; send; confirm;
//   3. POST links.next with the signature: the site reads the memo back from devnet;
//   4. a notice under review and a bad account are refused.
// DEVNET ONLY: the RPC's genesis hash is checked before anything is signed. Nothing is ever signed or sent on mainnet.
// Needs Node 22 (web3.js pulls an ESM-only dependency). Usage: SITE=https://sworn-three.vercel.app node scripts/actions-e2e.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Connection, Keypair, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";

const SITE = (process.env.SITE || "https://sworn-three.vercel.app").replace(/\/$/, "");
const RPC = process.env.SOLANA_RPC_DEVNET || "https://api.devnet.solana.com";
const list = (await (await fetch(`${SITE}/api/notices`)).json()).notices;
// a public demonstration notice (Sworn's own devnet token), and one real notice that is still under review
const NOTICE = process.env.NOTICE || list.find((n) => n.id.startsWith("D-")).id;
const HIDDEN = list.find((n) => n.status === "under_review")?.id;
const HOME = process.env.HOME_DIR || os.homedir();
const ex = (s) => `https://explorer.solana.com/tx/${s}?cluster=devnet`;
const must = (c, m) => { if (!c) throw new Error(m); };
const hdr = (h) => ({ "x-action-version": h.get("x-action-version"), "x-blockchain-ids": h.get("x-blockchain-ids"), cors: h.get("access-control-allow-origin") });
async function call(url, init) {
  const r = await fetch(url, init);
  const text = await r.text();
  let body = {};
  try { body = JSON.parse(text); } catch {}
  return { status: r.status, body, headers: r.headers, text };
}
const post = (url, b) => call(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });

const conn = new Connection(RPC, "confirmed");
must((await conn.getGenesisHash()).startsWith("EtWTRABZaYq6iMfeYKouRu166VU2xqa1"), `refusing: ${RPC} is not devnet`);
const issuer = Keypair.generate();
const proof = { label: "Sworn issuer-reply Blink end to end, external signer, devnet", at: new Date().toISOString(), site: SITE, cluster: "devnet", chain: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", notice: NOTICE, signer: issuer.publicKey.toBase58(), signerNote: "A fresh keypair made for this run. It is not a Sworn key. It was given 0.003 devnet SOL (no value) by Sworn's devnet notary key so it could pay the network fee; the funding transfer is listed below.", steps: [] };
const step = (o) => { proof.steps.push(o); console.log(o.step, o.explorer ?? ""); };

// 1. fund the external signer (devnet only)
const notaryPath = process.env.NOTARY_KEYPAIR_PATH || path.join(HOME, ".long-tail", "sworn", "notary-devnet.json");
must(existsSync(notaryPath), "no devnet funding key at " + notaryPath);
const notary = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(notaryPath, "utf8"))));
const fundSig = await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: notary.publicKey, toPubkey: issuer.publicKey, lamports: 3_000_000 })), [notary], { commitment: "confirmed" });
step({ step: "1. fund the external signer with devnet SOL", signature: fundSig, explorer: ex(fundSig) });

// 2. GET the card
const url = `${SITE}/api/actions/reply/${NOTICE}`;
const opt = await call(url, { method: "OPTIONS" });
const g = await call(url);
must(g.status === 200, `GET ${g.status} ${g.text.slice(0, 200)}`);
must(g.headers.get("x-action-version") === "2.4" && g.headers.get("x-blockchain-ids") === proof.chain && g.headers.get("access-control-allow-origin") === "*", "headers do not match Actions 2.4 on devnet");
must(opt.status === 204 || opt.status === 200, "OPTIONS must succeed");
must(["title", "description", "label", "icon"].every((k) => typeof g.body[k] === "string" && g.body[k]) && Array.isArray(g.body.links?.actions), "card is missing fields");
const iconStatus = (await fetch(g.body.icon)).status;
must(iconStatus === 200, "icon is not served");
const act = await call(`${SITE}/actions.json`);
must(act.status === 200 && act.body.rules?.some((r) => r.apiPath === "/api/actions/reply/*"), "actions.json missing the reply rule");
step({ step: "2. card GET conforms (headers, OPTIONS, fields, icon) and actions.json maps /notices/* to it", endpoint: url, optionsStatus: opt.status, headers: hdr(g.headers), title: g.body.title, actions: g.body.links.actions.map((a) => a.label), iconStatus, actionsJsonRules: act.body.rules });

// refusals first
const hidden = await call(`${SITE}/api/actions/reply/${HIDDEN}`);
const badAcct = await post(`${url}?stance=acknowledge`, { account: "not-a-key" });
must(!HIDDEN || hidden.status === 404, "a notice under review must not be offered");
must(badAcct.status === 400 && typeof badAcct.body.message === "string", "a bad account must be refused with {message}");
step({ step: "3. refusals: a notice under review is not offered; a bad account gets {message}", underReview: { status: hidden.status, message: hidden.body.message }, badAccount: { status: badAcct.status, message: badAcct.body.message } });

// 3. POST, sign, send, confirm
const text = "E2E test reply from an external signer on devnet.";
const p = await post(`${url}?stance=comment&text=${encodeURIComponent(text)}`, { account: issuer.publicKey.toBase58() });
must(p.status === 200 && p.body.type === "transaction" && /^[A-Za-z0-9+/]+={0,2}$/.test(p.body.transaction), `POST ${p.status} ${p.text.slice(0, 200)}`);
must(p.body.links?.next?.type === "post", "POST must chain links.next");
must((await conn.getGenesisHash()).startsWith("EtWTRABZaYq6iMfeYKouRu166VU2xqa1"), "not devnet");
const tx = Transaction.from(Buffer.from(p.body.transaction, "base64"));
must(tx.feePayer.toBase58() === issuer.publicKey.toBase58(), "the issuer must be the fee payer (no Sworn key signs)");
must(tx.instructions.length === 1 && tx.instructions[0].programId.toBase58() === "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", "the transaction must be one memo");
const memo = tx.instructions[0].data.toString("utf8");
tx.partialSign(issuer);
const sig = await conn.sendRawTransaction(tx.serialize());
const bh = await conn.getLatestBlockhash();
const res = await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
must(!res.value.err, "failed on chain: " + JSON.stringify(res.value.err));
step({ step: "4. POST {account} returns an unsigned devnet memo; the external signer signs, sends and confirms", endpoint: `${url}?stance=comment&text=...`, headers: hdr(p.headers), message: p.body.message, memo, feePayer: tx.feePayer.toBase58(), signature: sig, explorer: ex(sig) });

// 4. links.next
const d = await post(p.body.links.next.href, { account: issuer.publicKey.toBase58(), signature: sig });
must(d.status === 200 && d.body.type === "completed", `done ${d.status} ${d.text.slice(0, 300)}`);
step({ step: "5. links.next reads the memo back from devnet and answers with a completed card", href: p.body.links.next.href, status: d.status, title: d.body.title, description: d.body.description });
const wrong = await post(p.body.links.next.href, { account: Keypair.generate().publicKey.toBase58(), signature: sig });
step({ step: "5b. the same signature claimed by another account is refused", status: wrong.status, message: wrong.body.message });
must(wrong.status === 404, "a signature that this account did not sign must not verify");

proof.ok = true;
writeFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../docs/actions-e2e-proof.json"), JSON.stringify(proof, null, 2) + "\n");
console.log("wrote docs/actions-e2e-proof.json");
