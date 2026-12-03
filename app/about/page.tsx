import Link from "next/link";
import type { Metadata } from "next";
import { getEval, getSeal, getTotals } from "@/lib/server/data";
import { explorerAccount } from "@/lib/view/ui";
import { CONTACT_URL, contactEmail } from "@/lib/core/notices";
import { fmtInt } from "@/lib/core/numbers";
import { ReplyHow } from "@/components/ReplyHow";
import { PageHead } from "@/components/ui/PageHead";
import { I, type IconName } from "@/components/ui/Icons";

export const revalidate = 300;
export const metadata: Metadata = { title: "About", description: "Why Sworn exists, its independence policy, the right of reply, the method's limits and the corrections log." };

const TOC: [string, string][] = [
  ["what", "What Sworn is"],
  ["independence", "Independence"],
  ["reply", "Asking issuers to explain"],
  ["limits", "What the method can't do"],
  ["contact", "Who runs it"],
  ["corrections", "Corrections and changes"],
];

const CORRECTIONS: { at: string; text: string }[] = [
  {
    at: "4 Dec 2026",
    text: "A published Jito ruling said a wallet \"never held\" the token. It rested on a failed read of the wallet's history (the public RPC refused the request, and the empty answer was taken as no history). That was a false negative. A read that fails, is capped or comes back empty is now ruled Can't check (read failed), never a negative fact; every ruling of that kind is re-read. Notice N-0003, which rested on it, was withdrawn by a degraded run rather than by a person; real notices are no longer withdrawn automatically.",
  },
  {
    at: "2 Dec 2026",
    text: "Notice N-0008 (Streamflow) withdrawn before any hand check. Its text stays private, as for every notice that was never reviewed; the withdrawal is sealed on devnet.",
  },
  { at: "2 Dec 2026", text: "Guard v2: a share of supply such as “52% of total supply” is no longer read as a total; dollar figures are never token amounts. This removed false Differs rulings on Meteora and Kamino before publication." },
  { at: "2 Dec 2026", text: "Multisig rule G-701 counts only members with the vote permission. Helium's council now reads correctly." },
  { at: "2 Dec 2026", text: "Supply rule S-101 treats a launch or cap figure as a ceiling, so burns since launch no longer read as Differs." },
  { at: "2 Dec 2026", text: "First full run of 14 filings and the first devnet seal." },
];

export default async function AboutPage() {
  const [seal, ev, totals] = await Promise.all([getSeal(), getEval(), getTotals()]);
  const mail = contactEmail();
  const recall = Math.round((ev?.totals?.recall ?? 0) * 100);
  const labelled = ev?.totals?.labelled ?? 0;
  const PRINCIPLES: { ic: IconName; t: string; b: string }[] = [
    { ic: "coins", t: "Fees never change a ruling", b: "No plan can hide, soften or delay a notice." },
    { ic: "eye", t: "Every ruling is public", b: "Whoever pays and whoever is ruled on." },
    { ic: "layers", t: "Rules are versioned", b: "A change is re-applied to every filing at once and logged below." },
    { ic: "gavel", t: "Code decides, not the model", b: "The model reads the filings; it never decides a verdict." },
  ];
  return (
    <>
      <PageHead
        variant="center"
        kicker="About"
        title="Why Sworn exists"
        lede="Token issuers now publish standard disclosures. The publisher checks that every question has an answer. Sworn adds an independent, automated comparison of the answers with public chain and market data, claim by claim, with the evidence attached."
      />
      <div className="wrap ab">
        <nav className="ab-toc" aria-label="On this page">
          <p>On this page</p>
          <ul>
            {TOC.map(([id, t]) => (
              <li key={id}>
                <a href={`#${id}`}>{t}</a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ab-body">
          <section id="what" className="ab-sec">
            <h2>What Sworn is</h2>
            <p>
              Sworn is an agent and a public register. It reads each Solana token&apos;s transparency filing from the Blockworks register, lists the checkable claims it finds, and tests each one against Coingecko and the Solana chain under a fixed, versioned rule. Each ruling carries its evidence: every call, its time, an excerpt and a hash of the reply. The rulings are hashed into one Merkle root and sealed in a memo on Solana devnet, so anyone can check that a ruling hasn&apos;t changed since.
            </p>
            <dl className="pg-stats ab-stats" style={{ ["--n" as string]: 3 }}>
              <div>
                <dt>Filings on the register</dt>
                <dd>{fmtInt(totals.filings)}</dd>
              </div>
              <div>
                <dt>Claims ruled</dt>
                <dd>{fmtInt(totals.claims)}</dd>
              </div>
              <div>
                <dt>Reader recall, hand-labelled set</dt>
                <dd>{recall}%</dd>
              </div>
            </dl>
          </section>

          <section id="independence" className="ab-sec">
            <h2>Independence</h2>
            <ul className="ab-grid">
              {PRINCIPLES.map((p) => (
                <li key={p.t}>
                  <span className="ic" aria-hidden="true">
                    <I name={p.ic} />
                  </span>
                  <b>{p.t}</b>
                  <span>{p.b}</span>
                </li>
              ))}
            </ul>
            <p>Sworn is not affiliated with Blockworks or with any issuer on the register.</p>
          </section>

          <section id="reply" className="ab-sec">
            <h2>Asking issuers to explain</h2>
            <p>
              A notice never accuses. It says what the filing states, what the chain or the filing&apos;s own numbers show, and asks the issuer to explain the difference. Often there is a good reason, such as tokens moved to a wallet the filing doesn&apos;t name.
            </p>
            <p>
              A notice about a real issuer stays under review until it is checked by hand and sent to the issuer; only its number and filing are shown, and what it says is published 48 hours later. <ReplyHow lead="A reply is free and is not part of any paid plan." mail={mail} /> Corrections are listed <a href="#corrections">below</a>.
            </p>
            <Link className="tlink" href="/notices">
              Read the notices <I name="arrow" />
            </Link>
          </section>

          <section id="limits" className="ab-sec">
            <h2>What the method can&apos;t do</h2>
            <ul className="ab-limits">
              <li>
                <b>It does not find every claim.</b> The reader found {recall}% of {labelled} hand-labelled claims. A claim it misses is never ruled: a gap in coverage, not a wrong ruling. <Link href="/docs#eval">The eval</Link>
              </li>
              <li>
                <b>Some claims can&apos;t be checked.</b> When nothing public settles a claim, the ruling is Can&apos;t check and says why. It never guesses.
              </li>
              <li>
                <b>A ruling is a comparison, not a finding.</b> It is not a legal finding, an audit opinion or investment advice, and it does not judge intent.
              </li>
              <li>
                <b>Seals are on devnet.</b> The Merkle root goes into a memo on Solana devnet, written with Sworn&apos;s key. Keep the rulings you rely on, to compare later.
              </li>
              <li>
                <b>Data can lag.</b> Rulings are re-checked hourly; each one says when it was checked and which reply it rests on.
              </li>
            </ul>
          </section>

          <section id="contact" className="ab-sec">
            <h2>Who runs it</h2>
            <p>
              Sworn is run by an independent operator and is entered in the Long Tail hackathon (AI Agents track). Issuers, teams and readers can write on <a href={CONTACT_URL}>the project&apos;s GitHub issues</a>
              {mail ? (
                <>
                  {" "}
                  or to <a href={`mailto:${mail}`}>{mail}</a>
                </>
              ) : null}
              .
            </p>
            <dl className="kv ab-kv">
              <dt>Notary key</dt>
              <dd className="wrap-ok">{seal?.signer ? <a className="mono" href={explorerAccount(seal.signer, "devnet")}>{seal.signer}</a> : "Not set"}</dd>
              <dt>Cluster</dt>
              <dd>Solana devnet</dd>
              <dt>Rules</dt>
              <dd>
                <Link href="/docs#rules">The rules of the register</Link>
              </dd>
            </dl>
          </section>

          <section id="corrections" className="ab-sec">
            <h2>Corrections and changes</h2>
            <ol className="ab-log">
              {CORRECTIONS.map((c, i) => (
                <li key={i}>
                  <time>{c.at}</time>
                  <p>{c.text}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </>
  );
}
