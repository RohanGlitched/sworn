import Link from "next/link";
import type { HeroData } from "@/app/_lib/hero";
import { STAMP_WORD, rotFor } from "@/lib/view/ui";
import { fmtDateLong, fmtDateTimeUtc } from "@/lib/core/numbers";
import { BlindSeal } from "./Chapter";
import { HeroPlay } from "./HeroPlay";

/** A filing on the desk, ruling itself: underline or strike, then the stamp, then the seal.
    Pure CSS timing (see .hs-* in home.css), started as the page is parsed when the sheet is in view; reduced motion shows the end state. */
const INSERTS = new Set(["differs", "breached", "changed"]);
export function HeroSheet({ d }: { d: HeroData }) {
  return (
    <HeroPlay>
      <article className="hs paper" aria-label={`${d.issuer}'s Token Transparency filing with three of Sworn's rulings`}>
        <header className="hs-head">
          <p className="hs-kicker">Token Transparency Filing</p>
          <p className="hs-title">
            {d.issuer} <span>{d.ticker}</span>
          </p>
          <p className="hs-filed">
            Filed {fmtDateLong(d.filedDate)}
            <br />
            {d.authoredBy === "Blockworks" ? "Written by Blockworks" : `Written by ${d.issuer}`}
          </p>
        </header>
        <div className="hs-body">
          {d.passages.map((p, i) => (
            <div className={`hs-row v-${p.verdict}`} key={p.claimId} style={{ ["--i" as any]: i }}>
              <div className="hs-text">
                {p.title ? (
                  <p className="hs-h">
                    <span>{p.section.replace(/\(.*$/, "")}.</span> {p.title}
                  </p>
                ) : null}
                {p.kind === "p" ? (
                  <p className="hs-p">
                    {p.section.includes("(") ? <span className="hs-sub">{p.section.replace(/^\d+/, "")} </span> : null}
                    {p.segs.map((s, k) => (s.claimId ? <mark key={k} className={`hs-claim c-${p.verdict}`}>{s.text}</mark> : <span key={k}>{s.text}</span>))}
                  </p>
                ) : (
                  <dl className="hs-rec">
                    {p.fields?.map((f) => (
                      <div key={f.k}>
                        <dt>{f.k}</dt>
                        <dd className={/address/i.test(f.k) ? "hs-addr" : undefined}>{f.v}</dd>
                      </div>
                    ))}
                    {p.clause ? (
                      <div className="hs-implied">
                        <dt>Sworn reads</dt>
                        <dd>
                          <mark className={`hs-claim c-${p.verdict}`}>{p.clause}</mark>
                          {INSERTS.has(p.verdict) ? (
                            <ins className="hs-ins">
                              <b aria-hidden="true">‸</b> {p.note}
                            </ins>
                          ) : null}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                )}
              </div>
              <div className="hs-marg">
                <Link className="hs-stamp-link" href={`/filings/${d.slug}#${p.claimId}`} aria-label={`${STAMP_WORD[p.verdict]}: ${p.note}. Open exhibit ${p.letter}`}>
                  <span className={`stamp big hs-stamp v-${p.verdict}`} style={{ ["--rot" as any]: `${rotFor(p.claimId) * 2}deg` }}>
                    {STAMP_WORD[p.verdict]}
                  </span>
                  <span className="hs-note">
                    {p.note}
                    {p.letter ? <span className="hs-ex">Exhibit {p.letter}</span> : null}
                  </span>
                </Link>
              </div>
            </div>
          ))}
        </div>
        <footer className="hs-foot">
          <p>
            <b>Examined by Sworn</b>
            {fmtDateTimeUtc(d.ruledAt)}
            {d.seal ? `. Latest register seal ${d.seal.id}, Solana ${d.seal.cluster}.` : "."}
            {d.lastLetter ? ` Exhibit letters as on the full ruling page, A to ${d.lastLetter}.` : ""}
          </p>
          {d.seal ? (
            <div className="hs-seal" aria-hidden="true">
              <BlindSeal id={d.seal.id} count={d.seal.count} cluster={d.seal.cluster} />
            </div>
          ) : null}
        </footer>
      </article>
    </HeroPlay>
  );
}
