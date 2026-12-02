import Link from "next/link";
import type { Metadata } from "next";
import { getSeal } from "@/lib/server/data";
import { explorerAccount } from "@/lib/view/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "About", description: "Why Sworn exists, its independence policy, the right of reply and the corrections log." };

export default async function AboutPage() {
  const seal = await getSeal();
  return (
    <section className="section" style={{ paddingTop: 40 }}>
      <div className="wrap">
        <h1>Why Sworn exists</h1>
        <p className="lede" style={{ marginTop: 8 }}>
          Token issuers now publish standard disclosures. The publisher checks that every question has an answer. Sworn adds an independent, automated comparison of the answers with public chain and market data, claim by claim, with the evidence attached.
        </p>
        <div className="grid-2" style={{ marginTop: 32 }}>
          <div className="paper paper-pad" id="independence">
            <h2>Independence policy</h2>
            <ul style={{ marginTop: 10 }}>
              <li>Fees never change a ruling, and no tier can hide or delay a notice.</li>
              <li>Every ruling is public, whoever pays and whoever is ruled on.</li>
              <li>Rules are versioned. A change is re-applied to every filing at once and logged.</li>
              <li>The model reads the filings; it never decides a verdict.</li>
            </ul>
          </div>
          <div className="paper paper-pad" id="reply">
            <h2>Right of reply</h2>
            <p style={{ marginTop: 10 }}>
              An issuer named in a notice can reply, and the reply is published next to the notice in full, with a note on how Sworn confirmed it came from the issuer (its official site, domain or published channels).
            </p>
            <p className="small soft">A notice about a real issuer is checked by hand and sent to the issuer first. Its post text is shown only 48 hours later, and a reply that arrives before then is published with it.</p>
          </div>
        </div>
        <div className="grid-2" style={{ marginTop: 32 }}>
          <div className="paper paper-pad" id="corrections">
            <h2>Corrections and changelog</h2>
            <ul className="small" style={{ marginTop: 10 }}>
              <li>2 Dec 2026. Guard v2: a share of supply such as &ldquo;52% of total supply&rdquo; is no longer read as a total; dollar figures are never token amounts. This removed false Differs rulings on Meteora and Kamino before publication.</li>
              <li>2 Dec 2026. Multisig rule G-701 counts only members with the vote permission. Helium&apos;s council now reads correctly.</li>
              <li>2 Dec 2026. Supply rule S-101 treats a launch or cap figure as a ceiling, so burns since launch no longer read as Differs.</li>
              <li>2 Dec 2026. First full run of 14 filings and the first devnet seal.</li>
            </ul>
          </div>
          <div className="paper paper-pad" id="contact">
            <h2>Who runs it</h2>
            <p style={{ marginTop: 10 }}>
              Sworn is run by an independent operator. It is entered in the Long Tail hackathon (AI Agents track). Contact details for issuers and teams are published with the public launch.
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
