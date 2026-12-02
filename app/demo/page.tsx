import Link from "next/link";
import type { Metadata } from "next";
import { getSeal } from "@/lib/server/data";
import { explorerAccount, explorerTx, short } from "@/lib/view/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Demonstration filing", description: "How Sworn stages and catches a breach on its own labelled devnet token." };

export default async function DemoPage() {
  const seal = await getSeal();
  return (
    <section className="section" style={{ paddingTop: 40 }}>
      <div className="wrap">
        <span className="ribbon-demo">Demonstration filing written by Sworn</span>
        <h1 style={{ marginTop: 14 }}>Watch a breach get caught</h1>
        <p className="lede" style={{ marginTop: 8 }}>
          Real breaches can&apos;t be summoned on demand. So Sworn writes its own filing for its own token on Solana devnet, then breaks a promise in it, and you watch the agent notice. Nothing here is a real issuer, and it never enters the register&apos;s counts.
        </p>
        <div className="note-box" style={{ marginTop: 20, maxWidth: 760 }}>
          Status: designed, not live yet. The devnet notary that will seal each step is running{seal?.tx ? <> (last seal <a href={explorerTx(seal.tx, "devnet")}>{short(seal.tx, 6)}</a>)</> : null}. The token, its wallets and the Stage the breach button arrive in the next build. No timing is shown until it is measured.
        </div>

        <div className="paper paper-pad" style={{ marginTop: 28 }}>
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
            <p className="block">Treasury, team vesting, market-maker loan and exchange wallets, each with its address, all held by Sworn&apos;s own keys.</p>
            <p className="block h3">19. Token</p>
            <p className="block">Token-2022 mint with metadata. Mint authority revoked and freeze authority unset after the single mint.</p>
          </div>
        </div>

        <div className="grid-2" style={{ marginTop: 40 }}>
          <div>
            <h2>What happens when you press the button</h2>
            <ol className="steps" style={{ marginTop: 12 }}>
              <li>
                <div className="who">Stage the breach</div>
                <div className="small">Sworn&apos;s own key moves 5,000,000 EXHBT from the team vesting wallet to the exchange wallet. You sign nothing.</div>
              </li>
              <li>
                <div className="who">The watcher sees it</div>
                <div className="small">A subscription to the team wallet&apos;s token account fires on the transfer.</div>
              </li>
              <li>
                <div className="who">The examiner rules</div>
                <div className="small">Rule W-202 (locked wallet hasn&apos;t moved) turns from Holds to Breached, with the transfer as its exhibit.</div>
              </li>
              <li>
                <div className="who">Notice and seal</div>
                <div className="small">The crier files a notice and the notary writes a memo with the ruling&apos;s hash at once, not at the next hour.</div>
              </li>
              <li>
                <div className="who">Cure</div>
                <div className="small">Two minutes later the tokens go back. The ruling returns to Holds and the history keeps both.</div>
              </li>
            </ol>
          </div>
          <div>
            <h2>What is real and what is staged</h2>
            <ul style={{ marginTop: 12 }}>
              <li>Real: the transactions, the watcher, the verifier, the notice and the seal, on Solana devnet.</li>
              <li>Staged: the filing and the breach. Sworn wrote both, and both are labelled wherever they appear.</li>
              <li>The token has no market and no value. No liquidity pool is created, so nobody can buy it.</li>
              <li>One staging every 10 minutes, at most 40 a day. A queue shows the next slot.</li>
            </ul>
            <h3 style={{ marginTop: 20 }}>Devnet budget</h3>
            <p className="small">Mint with metadata, four token accounts, setup and revocations, and 40 breach-and-cure pairs a day for two weeks come to about 0.015 SOL in fees and rent on devnet, before reserves.</p>
            <p className="small">
              Notary: {seal?.signer ? <a href={explorerAccount(seal.signer, "devnet")}>{short(seal.signer, 6)}</a> : "not set"}. <Link href="/docs#rule-6">How seals work</Link>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
