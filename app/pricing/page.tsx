import Link from "next/link";
import type { Metadata } from "next";
import { callStats } from "@/lib/server/stats";
import { getTotals } from "@/lib/server/data";
import { fmtInt } from "@/lib/core/numbers";
import { TIERS } from "@/app/_lib/tiers";
import { Attribution } from "@/components/Attribution";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pricing", description: "The register is free. Paid plans are planned: they will buy speed, volume and tools, never a ruling." };

const PLAN_DETAIL: Record<string, { why: string; who: string }> = {
  analyst: {
    who: "Fund analysts and researchers",
    why: "Research desks want the gap between what was filed and what the chain shows, sized in dollars and exportable. Analyst is planned to cover 50 followed tokens, an alert when a ruling changes, and CSV export of rulings with their exhibits.",
  },
  desk: {
    who: "Exchange listing and compliance teams",
    why: "Listing teams carry filings their publisher says it does not verify. Desk is planned to turn each into a ruled document with evidence, alert when a declared wallet moves, export audit packs with Merkle proofs, and rule a new filing within 24 hours.",
  },
  issuer: {
    who: "Token foundations and investor relations",
    why: "Issuers want to show a filing is accurate. Issuer is planned to let a team countersign a declared wallet on chain for a verified badge, and pre-check a filing before it is published. None of this is built yet. Replying to a notice is not part of any plan: it is free for every issuer.",
  },
};

export default async function PricingPage() {
  const [stats, totals] = await Promise.all([callStats(), getTotals()]);
  const perFiling = totals.filings ? Math.round(stats.credits / totals.filings) : 0;
  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <div className="sec-head">
            <h1>Pricing</h1>
            <p className="lede">Every ruling, notice and seal is public and free. Paid plans will buy speed, volume and tools. No fee changes a ruling. The paid plans are planned and not on sale yet.</p>
          </div>
          <div className="tiers">
            {TIERS.map((t) => (
              <article key={t.id} id={t.id === "public" ? "public" : undefined} className={`tier${t.id === "public" ? " tier-live paper" : ""}`}>
                <p className="tier-state tiny">{t.state === "Live" ? "Live now" : "Planned, not on sale"}</p>
                <h2 className="tier-h">{t.tier}</h2>
                <p className="small soft">{t.who}</p>
                <p className="tier-price">
                  {t.price} <span className="small soft">{t.per}</span>
                </p>
                <ul className="small">
                  {t.job.map((j) => (
                    <li key={j}>{j}</li>
                  ))}
                </ul>
                {t.id === "public" ? (
                  <Link className="btn btn-sm btn-paper" href="/register">
                    Open the register
                  </Link>
                ) : (
                  <a className="btn btn-sm" href={`#${t.id}`}>
                    What it would include
                  </a>
                )}
              </article>
            ))}
          </div>
          <div className="agents-row" id="agents">
            <div>
              <h2 className="tier-h">Agents</h2>
              <p className="small soft">Other software agents</p>
            </div>
            <p className="small">A signed ruling bundle with its Merkle proof, paid per call over x402 in USDC on Solana. No key, no account. Planned for the next build.</p>
            <p className="tier-price">
              $0.01 <span className="small soft">a bundle</span>
            </p>
            <Link className="btn btn-sm" href="/docs#api">
              Read the free API
            </Link>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap">
          <div className="sec-head">
            <h2>Who the plans are for</h2>
            <p className="lede">Each plan answers a question someone already asks of a filing.</p>
          </div>
          <div className="plans">
            {Object.entries(PLAN_DETAIL).map(([id, p]) => (
              <article key={id} id={id} className="plan">
                <h3>{TIERS.find((t) => t.id === id)?.tier}</h3>
                <p className="small soft">{p.who}</p>
                <p>{p.why}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap split">
          <div>
            <h2>What it costs to run</h2>
            <p className="soft">
              Across the agent&apos;s log so far, {totals.filings} filings used {fmtInt(stats.credits)} Coingecko credits, about {fmtInt(perFiling)} per filing, plus {fmtInt(stats.tokens.i + stats.tokens.o)} model tokens to read them. Each seal on Solana costs one signature fee, 5,000 lamports, plus a small priority fee.
            </p>
            <p className="small faint">Measured from the agent log. The hourly re-runs cost more than a single run; the worker&apos;s budget is capped at 60,000 credits a month.</p>
            <Attribution />
          </div>
          <div id="independence">
            <h2>Independence</h2>
            <ul className="about-list">
              <li>Fees never change a ruling.</li>
              <li>No plan can hide, soften or delay a notice.</li>
              <li>Every ruling is public, whoever pays.</li>
              <li>Rule changes are versioned and re-applied to every filing at once.</li>
            </ul>
            <h3 style={{ marginTop: 24 }}>Can an issuer pay to remove a notice?</h3>
            <p className="soft">No. A notice stays with its ruling. If the ruling stops standing, the notice is withdrawn with the reason, and the withdrawal is sealed too.</p>
            <h3 style={{ marginTop: 18 }}>Is there a checkout?</h3>
            <p className="soft">
              Not yet. The paid plans open with the public launch. <Link href="/about#contact">Who runs Sworn</Link>.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
