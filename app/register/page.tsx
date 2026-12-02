import Link from "next/link";
import type { Metadata } from "next";
import { RegisterList, type RegRow } from "@/components/RegisterList";
import { Attribution } from "@/components/Attribution";
import { getDiscovered, getRegister } from "@/lib/server/data";
import { siteFacts } from "@/app/_lib/site";
import { fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import { ago } from "@/lib/view/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "The register", description: "Every Solana Token Transparency Filing, ruled claim by claim against Coingecko and the chain." };

export default async function RegisterPage() {
  const [reg, disc, facts] = await Promise.all([getRegister(), getDiscovered(), siteFacts()]);
  const live = facts.openNotices;
  const rows: RegRow[] = reg.rows
    .filter((r) => !r.meta.demo)
    .sort((a, b) => (a.meta.filedDate < b.meta.filedDate ? -1 : 1))
    .map((r, i) => ({
      slug: r.meta.slug,
      no: i + 1,
      issuer: r.meta.issuer,
      ticker: r.meta.ticker,
      filedDate: r.meta.filedDate,
      framework: r.meta.framework,
      ttfVersion: r.meta.ttfVersion,
      authoredBy: r.meta.authoredBy,
      strip: r.strip,
      counts: r.counts,
      ruledAt: r.ruledAt,
      hasWallets: r.hasWallets,
      openNotices: live.filter((n) => n.slug === r.meta.slug).length,
      struck: r.struck,
      classes: r.classes ?? null,
      undeclaredHolders: r.undeclaredHolders ?? 0,
    }));
  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <div className="pg-head">
            <div>
              <h1>The register</h1>
              <p className="lede">
                Every Solana Token Transparency filing, with each of its claims ruled against Coingecko and Solana mainnet. One mark per claim: red differs, violet doesn&apos;t add up, grey changed, blue holds, yellow can&apos;t check.
              </p>
            </div>
            <dl className="pg-facts">
              <div>
                <dt>Filings</dt>
                <dd>{fmtInt(rows.length)}</dd>
              </div>
              <div>
                <dt>Claims ruled</dt>
                <dd>{fmtInt(facts.claims)}</dd>
              </div>
              <div>
                <dt>To explain</dt>
                <dd>{fmtInt(facts.findings)}</dd>
              </div>
              <div>
                <dt>Last full run</dt>
                <dd className="pg-when">{ago(reg.at)}</dd>
              </div>
            </dl>
          </div>
          <RegisterList rows={rows} />
          <div className="pg-attrib">
            <Attribution />
            <p className="tiny faint">Last full run {fmtDateTimeUtc(reg.at)}. Filings are numbered in the order they were filed.</p>
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap split">
          <div>
            <h2>How a ruling is made</h2>
            <p className="soft">
              A language model lists the checkable claims in a filing, each with its exact quote. Code then strikes any claim whose quote, numbers or addresses aren&apos;t in the filing. Each claim left is ruled by a fixed, versioned rule that reads Coingecko and the Solana chain. The model never decides a verdict.
            </p>
            <p>
              <Link className="textlink" href="/docs#rule-3">
                Rule 3: how a verdict is reached
              </Link>
            </p>
          </div>
          <div>
            <h2>Filings not on the register</h2>
            {disc ? (
              <p className="soft">
                The clerk&apos;s last sweep read {fmtInt(disc.total)} filings from the Blockworks sitemaps. {fmtInt(rows.length)} are Solana-native tokens and are here; the others are on other chains, are bridged copies of tokens native elsewhere, or have no Coingecko id. The sweep runs every day at 03:30 UTC.
              </p>
            ) : (
              <p className="soft">The clerk sweeps the Blockworks register every day at 03:30 UTC. New Solana filings join the register as it finds them.</p>
            )}
            <p className="small faint">Filings marked &ldquo;prepared by Blockworks&rdquo; were written by Blockworks from public sources, not by the issuer. They are ruled the same way.</p>
          </div>
        </div>
      </section>
    </>
  );
}
