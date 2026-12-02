import Link from "next/link";
import type { Metadata } from "next";
import { FeeRows } from "@/components/FeeRows";
import { callStats } from "@/lib/server/stats";
import { getTotals } from "@/lib/server/data";
import { fmtInt } from "@/lib/core/numbers";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pricing", description: "The register is free. Fees pay for speed, volume and tooling, never for a ruling." };

export default async function PricingPage() {
  const [stats, totals] = await Promise.all([callStats(), getTotals()]);
  const perFiling = totals.filings ? Math.round(stats.credits / totals.filings) : 0;
  return (
    <section className="section" style={{ paddingTop: 40 }}>
      <div className="wrap">
        <h1>Fee schedule</h1>
        <p className="lede" style={{ marginTop: 8 }}>
          Every ruling, notice and seal is public and free. Paid tiers buy speed, volume and tools. No fee changes a ruling.
        </p>
        <div className="paper paper-pad" style={{ marginTop: 24 }}>
          <FeeRows />
          <div className="fee" id="agents">
            <div>
              <div style={{ fontWeight: 700 }}>Agents</div>
              <div className="small soft">Other software agents</div>
            </div>
            <div className="small">A signed ruling bundle with its Merkle proof, paid per call over x402. No key, no account. Planned for the next build.</div>
            <div className="price num">$0.01 / bundle</div>
            <Link className="btn small" href="/docs#api">
              Read the interface
            </Link>
          </div>
        </div>

        <div className="grid-2" style={{ marginTop: 56 }}>
          <div id="analyst">
            <h2>Who pays and why</h2>
            <p style={{ marginTop: 10 }}>
              <strong>Listing and compliance teams</strong> carry filings their publisher says it does not verify. Desk turns each into a ruled document with evidence and alerts when a declared wallet moves.
            </p>
            <p id="desk">
              <strong>Fund research desks</strong> want the gap between what was sworn and what the chain shows, priced in dollars and exportable. Analyst covers 50 tokens.
            </p>
            <p id="issuer">
              <strong>Issuers</strong> want to prove a filing is accurate. Countersigning a declared wallet on chain and replying from it is stronger than any statement on a website.
            </p>
          </div>
          <div>
            <h2>What it costs to run</h2>
            <p style={{ marginTop: 10 }}>
              The first full run of {totals.filings} filings used {fmtInt(stats.credits)} Coingecko credits, about {fmtInt(perFiling)} per filing, plus {fmtInt(stats.tokens.i + stats.tokens.o)} model tokens to read them. Each seal on Solana costs one signature fee, 5,000 lamports, plus a small priority fee.
            </p>
            <p className="small soft">These are measured from the agent log. Hourly checks cost more than one run; the worker&apos;s budget is capped at 60,000 credits a month.</p>
          </div>
        </div>

        <div className="grid-2" style={{ marginTop: 40 }}>
          <div id="independence">
            <h2>Independence</h2>
            <ul style={{ marginTop: 10 }}>
              <li>Fees never change a ruling.</li>
              <li>No tier can hide, soften or delay a notice.</li>
              <li>All rulings are public, whoever pays.</li>
              <li>Rule changes are versioned and re-applied to every filing at once.</li>
            </ul>
          </div>
          <div>
            <h2>Questions</h2>
            <p style={{ marginTop: 10 }}>
              <strong>Can an issuer pay to remove a notice?</strong> No. A notice stays with its ruling. The issuer can reply next to it.
            </p>
            <p>
              <strong>Is there a checkout?</strong> Not yet. Paid tiers open with the public launch; <Link href="/about#contact">how to get in touch</Link>.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
