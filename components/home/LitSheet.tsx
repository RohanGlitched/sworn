import type { SheetBlock } from "@/app/_lib/site";
import { fmtDateLong } from "@/lib/core/numbers";

/** The filing as a lit sheet of paper: the issuer's own words, set in the book serif. */
export function LitSheet({ blocks, issuer, ticker, filedDate, framework, ttfVersion, gaps, authoredBy, foot }: { foot?: string; blocks: SheetBlock[]; issuer: string; ticker: string; filedDate: string; framework: string; ttfVersion: string; gaps: string; authoredBy?: string }) {
  return (
    <article className="lit-sheet" aria-label={`Excerpt of ${issuer}'s Token Transparency filing`}>
      <header className="ls-head">
        <p className="ls-kicker">Token Transparency Filing</p>
        <h2 className="ls-title">
          {issuer} <span>{ticker}</span>
        </h2>
        <dl className="ls-meta">
          <dt>Framework</dt>
          <dd>
            {framework}, version {ttfVersion}
          </dd>
          <dt>Filed</dt>
          <dd>
            {fmtDateLong(filedDate)}, {authoredBy === "Blockworks" ? "by Blockworks" : "by the issuer"}
          </dd>
          <dt>Status</dt>
          <dd>{gaps.replace(/^Partial - /, "Partial, ")}</dd>
        </dl>
      </header>
      {blocks.map((b, i) => {
        if (b.kind === "h")
          return (
            <h3 key={i} className="ls-h">
              <span>{b.num}.</span> {b.text}
            </h3>
          );
        if (b.kind === "sub")
          return (
            <p key={i} className="ls-sub">
              {b.text}
            </p>
          );
        if (b.kind === "p")
          return (
            <p key={i} className="ls-p">
              {b.text}
            </p>
          );
        return (
          <table key={i} className="ls-table">
            <thead>
              <tr>
                {b.heads!.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows!.map((r, j) => (
                <tr key={j} className={b.mark === j ? "is-claim" : undefined}>
                  {r.map((c, k) => (
                    <td key={k}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );
      })}
      {foot ? <p className="ls-foot">{foot}</p> : null}
    </article>
  );
}
