import Link from "next/link";
import type { Metadata } from "next";
import { RegisterList, type RegRow } from "@/components/RegisterList";
import { Attribution } from "@/components/Attribution";
import { getDiscovered, getNotices, getRegister, getTotals } from "@/lib/server/data";
import { fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "The register", description: "Every Solana Token Transparency Filing, ruled claim by claim against Coingecko and the chain." };

export default async function RegisterPage() {
  const [reg, totals, disc, notices] = await Promise.all([getRegister(), getTotals(), getDiscovered(), getNotices()]);
  const rows: RegRow[] = reg.rows
    .slice()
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
      openNotices: notices.filter((n) => n.slug === r.meta.slug).length,
      struck: r.struck,
    }));
  return (
    <section className="section" style={{ paddingTop: 40 }}>
      <div className="wrap">
        <h1>The register</h1>
        <p className="lede" style={{ marginTop: 8 }}>
          {rows.length} Solana Token Transparency Filings and {fmtInt(totals.claims)} claims, each ruled against Coingecko and Solana mainnet. Last full run {fmtDateTimeUtc(reg.at)}. Filings are numbered in the order they were filed.
        </p>
        <RegisterList rows={rows} />
        <div style={{ marginTop: 12 }}>
          <Attribution />
        </div>

        <div className="grid-2" style={{ marginTop: 56 }}>
          <div>
            <h2>How a ruling is made</h2>
            <p style={{ marginTop: 10 }}>
              A language model lists the checkable claims in a filing, each with its exact quote. Code then strikes any claim whose quote, numbers or addresses aren&apos;t in the filing. Each surviving claim is ruled by a fixed, versioned rule that reads Coingecko and the Solana chain. The model never decides a verdict.
            </p>
            <p>
              <Link href="/docs#rule-3">Rule 3: how a verdict is reached</Link>
            </p>
          </div>
          <div>
            <h2>Filings not yet in the register</h2>
            {disc ? (
              <p style={{ marginTop: 10 }}>
                The clerk&apos;s last sweep read {fmtInt(disc.total)} filings from the Blockworks sitemaps. {fmtInt(rows.length)} are Solana-native tokens and are in the register; the others are on other chains, are bridged copies of tokens native elsewhere, or carry no Coingecko id. The sweep runs every day.
              </p>
            ) : (
              <p style={{ marginTop: 10 }}>
                The register opened with the {rows.length} Solana filings saved on 2 December 2026. The clerk&apos;s sweep of the full Blockworks register, which lists filings on every chain, comes in the next build. New Solana filings join the register as it finds them.
              </p>
            )}
            <p className="small soft">
              Filings marked &ldquo;prepared by Blockworks&rdquo; were written by Blockworks from public sources, not by the issuer. They are ruled the same way.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
