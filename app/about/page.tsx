import Link from "next/link";
import type { Metadata } from "next";
import { getSeal } from "@/lib/server/data";
import { explorerAccount } from "@/lib/view/ui";
import { CONTACT_URL, contactEmail } from "@/lib/core/notices";
import { ReplyHow } from "@/components/ReplyHow";

export const revalidate = 300;
export const metadata: Metadata = { title: "About", description: "Why Sworn exists, its independence policy, the right of reply and the corrections log." };

export default async function AboutPage() {
  const seal = await getSeal();
  const mail = contactEmail();
  return (
    <section className="page-top">
      <div className="wrap">
        <article className="paper about-sheet">
          <header className="ab-head">
            <h1>Why Sworn exists</h1>
            <p className="ab-lede">
              Token issuers now publish standard disclosures. The publisher checks that every question has an answer. Sworn adds an independent, automated comparison of the answers with public chain and market data, claim by claim, with the evidence attached. These four articles say how it keeps that comparison fair.
            </p>
          </header>

          <section className="ab-art" id="independence">
            <h2>
              <span>Article 1.</span> Independence
            </h2>
            <ol className="ab-clauses">
              <li>Fees never change a ruling, and no plan can hide or delay a notice.</li>
              <li>Every ruling is public, whoever pays and whoever is ruled on.</li>
              <li>Rules are versioned. A change is re-applied to every filing at once and logged below.</li>
              <li>The model reads the filings; it never decides a verdict.</li>
            </ol>
          </section>

          <section className="ab-art" id="reply">
            <h2>
              <span>Article 2.</span> Asking issuers to explain
            </h2>
            <p>
              A notice never accuses. It says what the filing states, what the chain or the filing&apos;s own numbers show, and asks the issuer to explain the difference. Often there is a good reason, such as tokens moved to a wallet the filing doesn&apos;t name.
            </p>
            <p>
              A notice about a real issuer stays under review until it is checked by hand and sent to the issuer; only its number and filing are shown, and what it says is published 48 hours later. A notice is filed when a ruling asks the issuer for an explanation. <ReplyHow lead="A reply is free and is not part of any paid plan." /> Corrections are listed in Article 4.
            </p>
          </section>

          <section className="ab-art" id="contact">
            <h2>
              <span>Article 3.</span> Who runs it
            </h2>
            <p>
              Sworn is run by an independent operator. It is entered in the Long Tail hackathon (AI Agents track). Issuers, teams and readers can write on <a href={CONTACT_URL}>the project&apos;s GitHub issues</a>
              {mail ? (
                <>
                  {" "}or to <a href={`mailto:${mail}`}>{mail}</a>
                </>
              ) : null}
              .
            </p>
            <p className="small">
              Notary key (devnet): {seal?.signer ? <a className="anywhere" href={explorerAccount(seal.signer, "devnet")}>{seal.signer}</a> : "not set"}. <Link href="/docs">The rules of the register</Link>.
            </p>
          </section>

          <section className="ab-art" id="corrections">
            <h2>
              <span>Article 4.</span> Corrections and changes
            </h2>
            <ol className="ab-log">
              <li>
                <time>2 Dec 2026</time>
                <p>Notice N-0008 (Streamflow) withdrawn before any hand check. Its text stays private, as for every notice that was never reviewed; the withdrawal is sealed on devnet.</p>
              </li>
              <li>
                <time>2 Dec 2026</time>
                <p>Guard v2: a share of supply such as &ldquo;52% of total supply&rdquo; is no longer read as a total; dollar figures are never token amounts. This removed false Differs rulings on Meteora and Kamino before publication.</p>
              </li>
              <li>
                <time>2 Dec 2026</time>
                <p>Multisig rule G-701 counts only members with the vote permission. Helium&apos;s council now reads correctly.</p>
              </li>
              <li>
                <time>2 Dec 2026</time>
                <p>Supply rule S-101 treats a launch or cap figure as a ceiling, so burns since launch no longer read as Differs.</p>
              </li>
              <li>
                <time>2 Dec 2026</time>
                <p>First full run of 14 filings and the first devnet seal.</p>
              </li>
            </ol>
          </section>
        </article>
      </div>
    </section>
  );
}
