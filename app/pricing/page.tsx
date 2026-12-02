import Link from "next/link";
import type { Metadata } from "next";
import { callStats } from "@/lib/server/stats";
import { getTotals } from "@/lib/server/data";
import { fmtInt } from "@/lib/core/numbers";
import { FeeSchedule } from "@/components/FeeSchedule";
import { Attribution } from "@/components/Attribution";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pricing", description: "The register is free. Paid plans are planned: they will buy speed, volume and tools, never a ruling." };

// Why each planned plan exists, printed under its row of the fee schedule.
const PLAN_DETAIL: Record<string, string> = {
  public: "Anyone can read every ruling with its exhibits, every notice and every seal, and check a seal against Solana devnet in the browser. This stays free.",
  analyst: "Research desks want the gap between what was filed and what the chain shows, sized in dollars and ready to export.",
  desk: "Listing teams carry filings their publisher says it does not verify. Desk would turn each into a ruled document with its evidence, and alert when a declared wallet moves.",
  issuer: "A foundation that wants to show its filing is accurate could countersign its wallets on chain. None of this is built yet. Replying to a notice is not part of any plan: it is free for every issuer.",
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
            <p className="lede">Reading the register costs nothing and needs no account. The paid plans are planned and not on sale yet; they are priced here so the way Sworn would earn its keep is in the open.</p>
          </div>
          <FeeSchedule detail={PLAN_DETAIL} agents />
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
