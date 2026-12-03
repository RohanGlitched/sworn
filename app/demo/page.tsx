import Link from "next/link";
import type { Metadata } from "next";
import { getSeal } from "@/lib/server/data";
import { getStore } from "@/lib/core/store";
import { explorerAccount, explorerTx, short } from "@/lib/view/ui";
import { DemoLive } from "@/components/DemoLive";
import { STANDING_DISCLAIMER } from "@/lib/core/types";

interface DemoToken {
  mint: string;
  supply: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  feePayer: string;
  wallets: Record<string, { owner: string; tokenAccount: string; initial: number }>;
  setupTxs: Record<string, string>;
}
const WALLET_NAME: Record<string, string> = { treasury: "Treasury", team: "Team vesting (locked to 30 June 2027)", mm: "Market-maker loan", reserve: "Reserve", exchange: "Exchange (receives the staged transfer)" };

export const revalidate = 60;
export const metadata: Metadata = { title: "Demonstration filing", description: "How Sworn stages and catches a breach on its own labelled devnet token." };

export default async function DemoPage() {
  const seal = await getSeal();
  const tok = await getStore().readJSON<DemoToken>("public", "demo/token.json");
  const raw = await getStore().readJSON<any>("public", "demo/latency.json").catch(() => null);
  const latency = raw?.host ? { ...raw, host: "worker" } : raw;
  return (
    <section className="page-top">
      <div className="wrap">
        <span className="ribbon-demo">Demonstration filing written by Sworn</span>
        <h1 style={{ margin: "14px 0" }}>Watch a breach get caught</h1>
        <p className="lede" style={{ marginBottom: 28 }}>
          Real breaches can&apos;t be summoned on demand. So Sworn writes its own filing for its own token on Solana devnet, then breaks a promise in it, and you watch the agent notice. Nothing here is a real issuer, and it never enters the register&apos;s counts.
        </p>
        <DemoLive initialLatency={latency} />

        <div className="paper paper-pad demo-sheet">
          <div className="caption">
            <div className="matter">In the matter of the Sworn Demonstration Exhibit token (EXHBT)</div>
            <div className="lines">Demonstration Token Transparency Filing in the B2 v2.0 shape, written by Sworn. Solana devnet only.</div>
          </div>
          <div className="typed">
            <p className="block h3">7. Initial Allocation</p>
            <p className="block">Treasury 600,000,000; team vesting 250,000,000; market-maker loan 10,000,000; reserve 140,000,000. Total 1,000,000,000 EXHBT.</p>
            <p className="block h3">8. Vesting</p>
            <p className="block">
              <span className="claim">Team vesting wallet: 250,000,000 EXHBT, locked, no transfers before 30 June 2027.</span>
            </p>
            <p className="block h3">11. Wallets</p>
            <p className="block">Treasury, team vesting, market-maker loan and reserve wallets, each with its address, all held by Sworn&apos;s own keys, and an exchange wallet that receives the staged transfer.</p>
            <p className="block h3">19. Token</p>
            <p className="block">Token-2022 mint with metadata. Mint authority revoked and freeze authority unset after the single mint.</p>
          </div>
        </div>

        <p className="small" style={{ marginTop: 12 }}>
          <Link href="/filings/sworn-demo">The demonstration filing, ruled claim by claim</Link>. Its live status as JSON: <a href="/api/demo/status">/api/demo/status</a>.
        </p>

        {tok && (
          <div className="demo-tok">
            <h2>The token and its wallets on devnet</h2>
            <p className="small" style={{ marginTop: 8 }}>
              Mint <a href={explorerAccount(tok.mint, "devnet")}>{short(tok.mint, 6)}</a>, {tok.supply.toLocaleString("en-US")} EXHBT, mint authority {tok.mintAuthority ? short(tok.mintAuthority, 4) : "revoked"}, freeze authority {tok.freezeAuthority ? short(tok.freezeAuthority, 4) : "none"}. Fees and rent are paid by the devnet notary <a href={explorerAccount(tok.feePayer, "devnet")}>{short(tok.feePayer, 4)}</a>.
              {tok.setupTxs.revokeMint ? (
                <>
                  {" "}
                  Mint authority revoked in <a href={explorerTx(tok.setupTxs.revokeMint, "devnet")}>this transaction</a>.
                </>
              ) : null}
            </p>
            <div className="table-scroll"><table className="table small" style={{ marginTop: 10 }}>
              <thead>
                <tr>
                  <th>Wallet</th>
                  <th>Owner</th>
                  <th>At setup</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(tok.wallets).map(([k, w]) => (
                  <tr key={k}>
                    <td>{WALLET_NAME[k] ?? k}</td>
                    <td>
                      <a href={explorerAccount(w.owner, "devnet")}>{short(w.owner, 4)}</a>
                    </td>
                    <td className="num">{w.initial.toLocaleString("en-US")}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>
        )}

        <div className="grid-2 demo-how">
          <div>
            <h2>What happens when you press the button</h2>
            <ol className="dsteps">
              <li>
                <div className="st-who">Stage the breach</div>
                <div className="small">Sworn&apos;s own key moves 5,000,000 EXHBT from the team vesting wallet to the exchange wallet. You sign nothing.</div>
              </li>
              <li>
                <div className="st-who">The watcher sees it</div>
                <div className="small">A subscription to the team wallet&apos;s token account fires on the transfer; a poll every 20 seconds backs it up.</div>
              </li>
              <li>
                <div className="st-who">The examiner rules</div>
                <div className="small">Rule W-202 (locked wallet hasn&apos;t moved) turns from Holds to Breached, with the transfer as its exhibit.</div>
              </li>
              <li>
                <div className="st-who">Notice and seal</div>
                <div className="small">The crier files a notice and the notary writes a memo with the ruling&apos;s hash at once, not at the next hour.</div>
              </li>
              <li>
                <div className="st-who">Cure</div>
                <div className="small">Two minutes later the tokens go back. The ruling returns to Holds as cured, the notice is marked cured with the reason, the cure is sealed, and the history keeps both transactions.</div>
              </li>
            </ol>
          </div>
          <div>
            <h2>What is real and what is staged</h2>
            <ul className="about-list">
              <li>Real: the transactions, the watcher, the verifier, the notice and the seal, on Solana devnet.</li>
              <li>Staged: the filing and the breach. Sworn wrote both, and both are labelled wherever they appear.</li>
              <li>The token has no market and no value. No liquidity pool is created, so nobody can buy it.</li>
              <li>One staging every 10 minutes, at most 40 a day. A queue shows the next slot.</li>
            </ul>
            <h3 style={{ marginTop: 20 }}>Devnet budget</h3>
            <p className="small">The mint with metadata, five token accounts, the single mint and the revocation cost 0.0054 devnet SOL (measured). Each breach-and-cure run is four transactions: two transfers and two memos.</p>
            <p className="small">
              Notary: {seal?.signer ? <a href={explorerAccount(seal.signer, "devnet")}>{short(seal.signer, 6)}</a> : "not set"}. <Link href="/docs#rule-6">How seals work</Link>
            </p>
          </div>
        </div>
        <p className="tiny soft" style={{ marginTop: 32 }}>
          {STANDING_DISCLAIMER}
        </p>
      </div>
    </section>
  );
}
