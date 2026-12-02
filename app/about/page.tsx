import Link from "next/link";
import type { Metadata } from "next";
import { getSeal } from "@/lib/server/data";
import { explorerAccount } from "@/lib/view/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "About", description: "Why Sworn exists, its independence policy, the right of reply and the corrections log." };

export default async function AboutPage() {
  const seal = await getSeal();
  return (
    <section className="page-top">
      <div className="wrap">
        <h1 style={{ marginBottom: 14 }}>Why Sworn exists</h1>
        <p className="lede">
          Token issuers now publish standard disclosures. The publisher checks that every question has an answer. Sworn adds an independent, automated comparison of the answers with public chain and market data, claim by claim, with the evidence attached.
        </p>
        <div className="grid-2 about-grid">
          <div className="paper paper-pad" id="independence">
            <h2>Independence policy</h2>
            <ul className="about-list">
              <li>Fees never change a ruling, and no tier can hide or delay a notice.</li>
              <li>Every ruling is public, whoever pays and whoever is ruled on.</li>
              <li>Rules are versioned. A change is re-applied to every filing at once and logged.</li>
              <li>The model reads the filings; it never decides a verdict.</li>
            </ul>
          </div>
          <div className="paper paper-pad" id="reply">
            <h2>Asking issuers to explain</h2>
            <p style={{ marginTop: 10 }}>
              A notice never accuses. It says what the filing states, what the chain or the filing&apos;s own numbers show, and asks the issuer to explain the difference. Often there is a good reason, such as tokens moved to a wallet the filing doesn&apos;t name.
            </p>
            <p className="small soft">
              A notice about a real issuer stays under review until it is checked by hand and sent to the issuer; only its number and filing are shown, and what it says is published 48 hours later. A reply is free and is not part of any paid plan: an issuer writes on <a href="https://github.com/RohanGlitched/sworn/issues">the project&apos;s GitHub issues</a>, and the reply is published next to the notice. Any correction is logged on this page.
            </p>
          </div>
        </div>
        <div className="grid-2 about-grid">
          <div className="paper paper-pad" id="corrections">
            <h2>Corrections and changelog</h2>
            <ul className="small about-list">
              <li>2 Dec 2026. Notice N-0008 (Streamflow) withdrawn before any hand check. Its text stays private, as for every notice that was never reviewed; the withdrawal is sealed on devnet.</li>
              <li>2 Dec 2026. Guard v2: a share of supply such as &ldquo;52% of total supply&rdquo; is no longer read as a total; dollar figures are never token amounts. This removed false Differs rulings on Meteora and Kamino before publication.</li>
              <li>2 Dec 2026. Multisig rule G-701 counts only members with the vote permission. Helium&apos;s council now reads correctly.</li>
              <li>2 Dec 2026. Supply rule S-101 treats a launch or cap figure as a ceiling, so burns since launch no longer read as Differs.</li>
              <li>2 Dec 2026. First full run of 14 filings and the first devnet seal.</li>
            </ul>
          </div>
          <div className="paper paper-pad" id="contact">
            <h2>Who runs it</h2>
            <p style={{ marginTop: 10 }}>
              Sworn is run by an independent operator. It is entered in the Long Tail hackathon (AI Agents track). Issuers, teams and readers can write on <a href="https://github.com/RohanGlitched/sworn/issues">the project&apos;s GitHub issues</a>; there is no email address yet.
            </p>
            <p className="small">
              Notary key (devnet): {seal?.signer ? <a href={explorerAccount(seal.signer, "devnet")}>{seal.signer}</a> : "not set"}
            </p>
            <p className="small">
              <Link href="/docs">The rules of the register</Link>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
