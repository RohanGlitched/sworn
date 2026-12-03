import Link from "next/link";
import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { PageHead } from "@/components/ui/PageHead";
import { Attribution } from "@/components/ui/Attribution";
import { I } from "@/components/ui/Icons";
import { V } from "@/components/ui/verdict";
import { RegisterApp } from "@/components/register/RegisterApp";
import type { Group, RegItem } from "@/components/register/types";
import { getDiscovered, getRegister, getRulings } from "@/lib/server/data";
import { RULE_TITLES, SEVERITY, rowTally, siteFacts } from "@/app/_lib/site";
import { fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import { ago } from "@/lib/view/ui";
import type { Verdict } from "@/lib/core/types";

export const revalidate = 120;
export const metadata: Metadata = {
  title: "The register",
  description: "Every Solana Token Transparency filing on the Blockworks register, with each claim the reader found ruled against Coingecko and the chain.",
};

function groupOf(counts: Record<Verdict, number> | null, explain: number): Group {
  if (!counts) return "unruled";
  if (explain > 0) return "explain";
  if (counts.changed > 0) return "changed";
  if ((counts.under_review ?? 0) > 0) return "review";
  return "clean";
}

export default async function RegisterPage() {
  const [reg, disc, facts] = await Promise.all([getRegister(), getDiscovered(), siteFacts()]);
  const live = facts.openNotices;
  const ordered = reg.rows.filter((r) => !r.meta.demo).sort((a, b) => (a.meta.filedDate < b.meta.filedDate ? -1 : 1));
  const items: RegItem[] = await Promise.all(
    ordered.map(async (r, i) => {
      const set = r.counts ? await getRulings(r.meta.filingId) : null;
      // the gated rulings: a withheld one carries only "Under review (N-…)"
      const top = (set?.rulings ?? [])
        .filter((x) => x.verdict !== "under_review")
        .sort((a, b) => SEVERITY[a.verdict] - SEVERITY[b.verdict])
        .slice(0, 4)
        .map((x) => ({ id: x.claimId, rule: x.rule, ruleTitle: RULE_TITLES[x.rule] ?? x.rule, verdict: x.verdict, headline: x.headline }));
      const explain = r.explain ?? 0;
      return {
        slug: r.meta.slug,
        no: i + 1,
        issuer: r.meta.issuer,
        ticker: r.meta.ticker,
        filedDate: r.meta.filedDate,
        framework: r.meta.framework,
        ttfVersion: r.meta.ttfVersion,
        blockworks: r.meta.authoredBy === "Blockworks",
        sourceUrl: r.meta.sourceUrl,
        strip: r.strip,
        counts: r.counts,
        claims: r.strip.length,
        explain,
        review: r.counts?.under_review ?? 0,
        changed: r.counts?.changed ?? 0,
        ruledAt: r.ruledAt,
        hasWallets: r.hasWallets,
        openNotices: live.filter((n) => n.slug === r.meta.slug && !n.underReview).length,
        reviewNotices: live.filter((n) => n.slug === r.meta.slug && n.underReview).length,
        struck: r.struck,
        tally: rowTally(r),
        priceUsd: r.priceUsd ?? null,
        undeclaredHolders: r.undeclaredHolders ?? 0,
        group: groupOf(r.counts, explain),
        top,
      };
    }),
  );

  const published = live.filter((n) => !n.underReview).length;
  const stats: { n: number; label: string; c?: string; href?: string }[] = [
    { n: items.length, label: "filings" },
    { n: facts.claims, label: "claims ruled" },
    { n: facts.counts.changed, label: "changed since filing", c: V.changed.c },
    { n: facts.counts.holds, label: "hold", c: V.holds.c },
    { n: facts.explain, label: "ask to explain", c: V.differs.c },
    { n: facts.counts.under_review ?? 0, label: "held for hand-check", c: V.under_review.c },
    { n: published, label: published === 1 ? "published notice" : "published notices", href: "/notices" },
  ].filter((s) => s.n > 0 || s.label === "filings");

  return (
    <>
      <PageHead
        variant="inline"
        title="The register"
        lede={
          <>
            Every Solana Token Transparency filing on the Blockworks register. Each claim the reader found is ruled against Coingecko and the chain; on a hand-labelled set the reader finds 70% of them.
          </>
        }
        side={
          <>
            <Link className="btn btn-ghost btn-sm" href="/docs#rules">
              <I name="book" />
              How rulings work
            </Link>
            <a className="btn btn-ghost btn-sm" href="/api/rulings">
              <I name="code" />
              JSON
            </a>
          </>
        }
      />

      <section className="rg-page">
        <div className="wrap">
          <dl className="rg-stats" aria-label="The register in numbers">
            {stats.map((s) => {
              const body = (
                <>
                  <dt>
                    {s.c ? <i className="d" style={{ "--c": s.c } as CSSProperties} aria-hidden="true" /> : null}
                    {s.label}
                  </dt>
                  <dd className="num">{fmtInt(s.n)}</dd>
                </>
              );
              return s.href ? (
                <Link key={s.label} href={s.href} className="rg-stat link">
                  {body}
                </Link>
              ) : (
                <div key={s.label} className="rg-stat">
                  {body}
                </div>
              );
            })}
          </dl>

          <RegisterApp items={items} runAt={reg.at} runAgo={ago(reg.at)} />

          <div className="rg-after">
            <Attribution />
            <p className="tiny faint">Last full run {fmtDateTimeUtc(reg.at)}. Filings are numbered in the order they were filed.</p>
          </div>
        </div>
      </section>

      <section className="rg-more">
        <div className="wrap rg-more-grid">
          <div className="rg-note">
            <span className="rg-note-ic" aria-hidden="true">
              <I name="gavel" />
            </span>
            <h2 className="h3">How a ruling is made</h2>
            <p>
              A language model lists the checkable claims in a filing, each with its exact quote. Code strikes any claim whose quote, numbers or addresses aren&apos;t in the filing. Each claim left is ruled by a fixed, versioned rule that reads Coingecko and the Solana chain. The model never decides a verdict.
            </p>
            <Link className="tlink" href="/docs#verdicts">
              How each verdict is reached
              <I name="arrow" />
            </Link>
          </div>
          <div className="rg-note">
            <span className="rg-note-ic" aria-hidden="true">
              <I name="layers" />
            </span>
            <h2 className="h3">Filings not on the register</h2>
            <p>
              {disc
                ? `The clerk's last sweep read ${fmtInt(disc.total)} filings from the Blockworks sitemaps. ${fmtInt(items.length)} are Solana-native tokens and are here; the others are on other chains, are bridged copies of tokens native elsewhere, or have no Coingecko id. The sweep runs every day at 03:30 UTC.`
                : "The clerk sweeps the Blockworks register every day at 03:30 UTC. New Solana filings join the register as it finds them."}
            </p>
            <p className="faint tiny">Filings marked &ldquo;prepared by Blockworks&rdquo; were written by Blockworks from public sources, not by the issuer. They are ruled the same way.</p>
          </div>
        </div>
      </section>
    </>
  );
}
