import Link from "next/link";
import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { callStats } from "@/lib/server/stats";
import { getTotals } from "@/lib/server/data";
import { fmtInt } from "@/lib/core/numbers";
import { TIERS } from "@/app/_lib/tiers";
import { PageHead } from "@/components/ui/PageHead";
import { Attribution } from "@/components/ui/Attribution";
import { I } from "@/components/ui/Icons";

export const revalidate = 300;
export const metadata: Metadata = { title: "Pricing", description: "The register is free. Paid plans are planned: they will buy speed, volume and tools, never a ruling." };

// Why each plan exists.
const PLAN_DETAIL: Record<string, string> = {
  public: "Anyone can read every ruling with its exhibits, every notice and every seal, and check a seal against Solana devnet in the browser. This stays free.",
  analyst: "Research desks want the gap between what was filed and what the chain shows, sized in dollars and ready to export.",
  desk: "Listing teams carry filings their publisher says it does not verify. Desk would turn each into a ruled document with its evidence, and alert when a declared wallet moves.",
  issuer: "A foundation that wants to show its filing is accurate could countersign its wallets on chain. None of this is built yet. Replying to a notice is not part of any plan: it is free for every issuer.",
};
const dotC = (state: string) => ({ "--c": state === "Live" ? "var(--v-holds)" : "var(--v-cant)" }) as CSSProperties;

export default async function PricingPage() {
  const [stats, totals] = await Promise.all([callStats(), getTotals()]);
  const perFiling = totals.filings ? Math.round(stats.credits / totals.filings) : 0;
  return (
    <>
      <PageHead
        variant="center"
        kicker="Plans"
        title="Pricing"
        lede="Reading the register costs nothing and needs no account. The paid plans are planned and not on sale; they are priced here so the way Sworn would earn its keep is in the open."
      />
      <section className="pg-band">
        <div className="wrap">
          <div className="tiers pr-tiers">
            {TIERS.map((t) => (
              <article key={t.id} className={`tier${t.state === "Live" ? " live" : ""}`}>
                <div className="tier-h">
                  <h2 className="h3">{t.tier}</h2>
                  <span className="state">
                    <i className="d" style={dotC(t.state)} aria-hidden="true" />
                    {t.state === "Live" ? "Live" : "Planned, not on sale"}
                  </span>
                </div>
                <p className="who">{t.who}</p>
                <div className="price">
                  {t.price}
                  {t.per ? <small>{t.per}</small> : null}
                </div>
                <ul>
                  {t.job.map((j) => (
                    <li key={j}>
                      <I name="check" />
                      {j}
                    </li>
                  ))}
                </ul>
                {t.state === "Live" ? (
                  <Link className="btn btn-sm btn-primary" href={t.cta.href}>
                    {t.cta.label}
                  </Link>
                ) : (
                  <a className="btn btn-sm btn-ghost" href={`#${t.id}`}>
                    Why this plan
                  </a>
                )}
              </article>
            ))}
          </div>
          <div className="pr-agents" id="agents">
            <div>
              <span className="state">
                <i className="d" style={dotC("Planned")} aria-hidden="true" />
                Planned, not on sale
              </span>
              <b>Agents</b>
              <p>A signed ruling bundle with its Merkle proof, paid per call over x402 in USDC on Solana, with no key and no account. Until then the same rulings are free as JSON.</p>
            </div>
            <div className="pr-agents-r">
              <span className="price">
                $0.01<small>a bundle</small>
              </span>
              <Link className="btn btn-sm btn-ghost" href="/docs#api">
                <I name="code" />
                Read the free API
              </Link>
            </div>
          </div>
          <p className="pr-rule">
            <I name="shield" />
            Fees buy speed, volume and tools. No fee changes, hides or delays a ruling or a notice, and an issuer&apos;s reply is always free.
          </p>
        </div>
      </section>

      <section className="pg-sec" aria-labelledby="plans-h">
        <div className="wrap">
          <div className="pg-h2">
            <h2 id="plans-h">What each plan is for</h2>
            <p>Only the public register is live. The rest is a plan, written down so nobody has to guess how Sworn would be paid for.</p>
          </div>
          <div className="pr-plans">
            {TIERS.map((t) => (
              <section key={t.id} id={t.id} className="pr-plan" aria-labelledby={`${t.id}-h`}>
                <div className="pr-plan-l">
                  <h3 id={`${t.id}-h`}>{t.tier}</h3>
                  <span className="state">
                    <i className="d" style={dotC(t.state)} aria-hidden="true" />
                    {t.state === "Live" ? "Live now" : "Planned, not on sale"}
                  </span>
                  <span className="pr-price">
                    {t.price}
                    {t.per ? ` ${t.per}` : ""}
                  </span>
                </div>
                <div className="pr-plan-r">
                  <p>{PLAN_DETAIL[t.id]}</p>
                  <ul>
                    {t.job.map((j) => (
                      <li key={j}>{j}</li>
                    ))}
                  </ul>
                </div>
              </section>
            ))}
          </div>
        </div>
      </section>

      <section className="pg-sec" aria-labelledby="cost-h">
        <div className="wrap pr-two">
          <div>
            <h2 className="pr-h" id="cost-h">
              What it costs to run
            </h2>
            <dl className="pg-stats pr-cost" style={{ "--n": 3 } as CSSProperties}>
              <div>
                <dt>Coingecko credits so far</dt>
                <dd>{fmtInt(stats.credits)}</dd>
              </div>
              <div>
                <dt>Per filing, about</dt>
                <dd>{fmtInt(perFiling)}</dd>
              </div>
              <div>
                <dt>Model tokens</dt>
                <dd>{fmtInt(stats.tokens.i + stats.tokens.o)}</dd>
              </div>
            </dl>
            <p className="pr-p">
              Across the agent&apos;s log so far, {totals.filings} filings used {fmtInt(stats.credits)} Coingecko credits, plus {fmtInt(stats.tokens.i + stats.tokens.o)} model tokens to read them. Each seal on Solana devnet costs one signature fee, 5,000 lamports, plus a small priority fee. The hourly re-runs cost more than a single run; the worker&apos;s budget is capped at 60,000 credits a month.
            </p>
            <Attribution />
          </div>
          <div id="independence">
            <h2 className="pr-h">Independence</h2>
            <div className="faq pr-faq">
              <details open>
                <summary>
                  Can an issuer pay to remove a notice?
                  <I name="chev" />
                </summary>
                <p>No. A notice stays with its ruling. If the ruling stops standing, the notice is withdrawn with the reason, and the withdrawal is sealed too.</p>
              </details>
              <details>
                <summary>
                  Does paying change a ruling?
                  <I name="chev" />
                </summary>
                <p>No. Every ruling is public, whoever pays. Rule changes are versioned and re-applied to every filing at once.</p>
              </details>
              <details>
                <summary>
                  Is there a checkout?
                  <I name="chev" />
                </summary>
                <p>
                  Not yet. The paid plans open with the public launch. <Link className="ln" href="/about#contact">Who runs Sworn</Link>.
                </p>
              </details>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
