import Link from "next/link";
import type { Metadata } from "next";
import { RegisterList, type RegRow } from "@/components/RegisterList";
import { Attribution } from "@/components/Attribution";
import { getDiscovered, getRegister } from "@/lib/server/data";
import { rowTally, siteFacts } from "@/app/_lib/site";
import { fmtDateTimeUtc, fmtInt, fmtTimeUtc } from "@/lib/core/numbers";
import { Docket } from "@/components/Docket";
import { ago } from "@/lib/view/ui";

export const revalidate = 120;
export const metadata: Metadata = { title: "The register", description: "Every Solana Token Transparency Filing, with each claim the reader found ruled against Coingecko and the chain." };

export default async function RegisterPage() {
  const [reg, disc, facts] = await Promise.all([getRegister(), getDiscovered(), siteFacts()]);
  const live = facts.openNotices;
  const explain = facts.explain;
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
      reviewNotices: live.filter((n) => n.slug === r.meta.slug && n.underReview).length,
      struck: r.struck,
      classes: r.classes ?? null,
      undeclaredHolders: r.undeclaredHolders ?? 0,
      explain: r.explain ?? 0,
      tally: rowTally(r),
    }));
  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <div className="pg-head solo">
            <div>
              <h1>The register</h1>
              <p className="lede">
                Every Solana Token Transparency filing, with each claim the reader found in it (70% recall on a hand-labelled set) ruled against Coingecko and Solana mainnet. One mark per claim. Large holders a filing doesn&apos;t name are listed on its own page, as context.
              </p>
            </div>
          </div>
          <Docket
            className="pg-docket"
            head={<>Last full run {fmtTimeUtc(reg.at).replace(/:\d\d UTC$/, " UTC")}, {ago(reg.at)}</>}
            items={[
              { n: fmtInt(rows.length), label: "filings" },
              { n: fmtInt(facts.claims), label: "claims ruled" },
              { n: fmtInt(facts.counts.holds), label: "hold" },
              { n: fmtInt(explain), label: "ask for an explanation", tone: "find" },
              { n: fmtInt(facts.counts.under_review ?? 0), label: "under review" },
              { n: fmtInt(facts.counts.changed), label: "changed since filing, nothing asked" },
              { n: fmtInt(live.length), label: `open notice${live.length === 1 ? "" : "s"}${live.length && live.every((n) => n.underReview) ? ", all under review" : ""}`, href: "/notices" },
            ]}
          />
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
