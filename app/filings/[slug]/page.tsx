import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { FilingDoc } from "@/components/FilingDoc";
import { SealBlock } from "@/components/Seal";
import { Stamp } from "@/components/Stamp";
import { Strip, Legend } from "@/components/Strip";
import { Attribution } from "@/components/Attribution";
import { filingView, sealLite } from "@/lib/server/view";
import { getHistory, getNotices, getRegister } from "@/lib/server/data";
import { fmtDateLong, fmtDateTimeUtc, fmtInt, fmtUsd } from "@/lib/core/numbers";
import { VERDICT_LONG, explorerAccount, short, writtenBy } from "@/lib/view/ui";
import { STANDING_DISCLAIMER, type Verdict } from "@/lib/core/types";
import { SEVERITY } from "@/app/_lib/site";
import { mergeGroups } from "@/lib/view/merge";
import { ReplyHow } from "@/components/ReplyHow";

// stored rulings change at most hourly; pages are rebuilt in the background
export const revalidate = 300;

export async function generateStaticParams() {
  return (await getRegister()).rows.map((r) => ({ slug: r.meta.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const v = await filingView(slug);
  if (!v) return { title: "Filing not found" };
  return { title: `${v.meta.issuer} (${v.meta.ticker}) ruling`, description: `Each claim the reader found in the ${v.meta.issuer} Token Transparency Filing of ${fmtDateLong(v.meta.filedDate)}, ruled against Coingecko and Solana.` };
}


export default async function FilingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const v = await filingView(slug);
  if (!v) notFound();
  const [seal, notices, history, reg] = await Promise.all([sealLite(), getNotices(), getHistory(v.meta.filingId), getRegister()]);
  const set = v.rulings ? Object.values(v.rulings).filter(Boolean) : [];
  const counts = (v.claims && set.reduce((m, r) => ((m[r!.verdict] = (m[r!.verdict] ?? 0) + 1), m), {} as Record<Verdict, number>)) || {};
  // one count per verdict, the same figures as the stamps below and the register (identity checks are Holds)
  const ORDER: Verdict[] = ["differs", "breached", "doesnt_add_up", "under_review", "changed", "holds", "cant_check"];
  const summary = ORDER.filter((k) => counts[k]).map((k) => `${counts[k]} ${VERDICT_LONG[k]}`).join(", ");
  const explainN = set.filter((r) => r!.explanationRequested && r!.verdict !== "under_review").length;
  const reviewN = counts.under_review ?? 0;
  const changedN = counts.changed ?? 0;
  const no = reg.rows
    .slice()
    .sort((a, b) => (a.meta.filedDate < b.meta.filedDate ? -1 : 1))
    .findIndex((r) => r.meta.slug === slug) + 1;
  const row = reg.rows.find((r) => r.meta.slug === slug);
  const cant = v.doc.order.map((id) => v.rulings[id]).filter((r) => r && r.verdict === "cant_check");
  const struck = v.claimsFile?.struck ?? [];
  const mine = notices.filter((n) => n.slug === slug);
  const ruledAt = row?.ruledAt;
  const m = v.meta;
  const authored = m.authoredBy;
  const findings = v.ruleSet?.findings;

  const caption = (
    <div className="caption">
      <div className="matter">
        In the matter of the {m.issuer} token ({m.ticker})
      </div>
      <div className="lines">
        {m.demo ? "Demonstration, outside the register" : `Register No. ${String(no).padStart(4, "0")}`}. Token Transparency Filing ({m.framework} v{m.ttfVersion}), filed {fmtDateLong(m.filedDate)}
        . {writtenBy({ authoredBy: authored, issuer: m.issuer, demo: m.demo })}{m.demo ? " on Solana devnet; not a real issuer and not in the register's counts" : ""}.
        <br />
        Mint <a href={explorerAccount(m.mint, m.cluster)}>{short(m.mint, 6)}</a>
        {m.coingeckoId ? (
          <>
            , Coingecko id <a href={`https://www.coingecko.com/en/coins/${m.coingeckoId}`}>{m.coingeckoId}</a>
          </>
        ) : null}
        . Publisher&apos;s completeness note: {m.gaps}.
        <br />
        {v.doc.order.length} claims ruled{ruledAt ? ` at ${fmtDateTimeUtc(ruledAt)}` : ""}: {summary || "none yet"}. <a href={m.sourceUrl}>Read the filing as published</a>.
      </div>
    </div>
  );
  const closing = (
    <div className="doc-close">
      <SealBlock seal={seal} rulingHashes={v.doc.order.map((id) => ({ claimId: id, ruling: v.rulings[id] as any })).filter((x) => x.ruling)} />
    </div>
  );

  const schedule = v.doc.order
    .map((id) => ({ id, r: v.rulings[id], c: v.claims[id] }))
    .filter((x) => x.r)
    .sort((a, b) => SEVERITY[a.r!.verdict] - SEVERITY[b.r!.verdict] || v.doc.order.indexOf(a.id) - v.doc.order.indexOf(b.id));
  // identical rulings in one section print once, ×N
  const groups = mergeGroups(v.doc.order, v.rulings, v.claims);
  const scheduleRows = schedule.filter((x) => !groups.follower.has(x.id));

  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <p className="crumb">
            <Link href="/register">The register</Link> / {m.issuer}
          </p>
          <div className="pg-head">
            <div>
              <h1>
                {m.issuer} <span className="faint">{m.ticker}</span>
              </h1>
              <p className="lede">
                {m.demo ? "Sworn's own demonstration filing on Solana devnet, outside the register's counts. " : ""}
                Every claim in the Token Transparency filing of {fmtDateLong(m.filedDate)}, ruled against Coingecko and Solana.{" "}
                {[
                  explainN ? `${explainN} ${explainN === 1 ? "ruling asks" : "rulings ask"} the issuer for an explanation.` : "",
                  reviewN ? `${reviewN} ${reviewN === 1 ? "ruling is" : "rulings are"} under review, published after a hand check and 48 hours' notice to the issuer.` : "",
                  changedN ? `${changedN} changed since filing, with nothing asked.` : "",
                  !explainN && !reviewN ? "Nothing in it asks the issuer for an explanation." : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              </p>
              <div className="actions" style={{ marginTop: 18 }}>
                <a className="btn btn-paper" href="#doc">
                  Read the ruled filing
                </a>
                {!m.demo && (
                  <Link className="btn" href={`/agent?f=${slug}#bench`}>
                    Put it on the bench
                  </Link>
                )}
                <a className="btn" href={m.sourceUrl}>
                  The filing as published
                </a>
              </div>
            </div>
            <div className="fl-sum">
              {row && <Strip marks={row.strip} />}
              <p className="small soft">
                {summary}
                {v.rulings && row?.priceUsd ? `. Priced at ${fmtUsd(row.priceUsd)} per ${m.ticker} on Coingecko.` : "."}
              </p>
            </div>
          </div>

          {schedule.length > 0 && (
            <section className="sched" aria-labelledby="sched-h">
              <h2 id="sched-h" className="sched-h">
                Schedule of claims
              </h2>
              <p className="small soft">Most serious first. Each links to its place in the filing and its exhibits.</p>
              <ol className="sched-list">
                {scheduleRows.map(({ id, r, c }) => {
                  const n = groups.lead[id]?.length ?? 1;
                  return (
                    <li key={id}>
                      <a href={`#${id}`} className={`sched-row v-${r!.verdict}`}>
                        <span className="sched-s">§{c?.section}</span>
                        <Stamp verdict={r!.verdict} id={id} small />
                        <span className="sched-t">
                          {r!.verdict === "under_review" ? `Notice ${r!.withheld?.notice ?? ""}, under review` : r!.headline}
                          {n > 1 ? <b className="sched-x"> ×{n}</b> : null}
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          <div id="doc" className="doc-wrap">
            <FilingDoc doc={v.doc} claims={v.claims} rulings={v.rulings} letters={v.letters} slug={slug} caption={caption} closing={closing} cluster={m.cluster} />
          </div>
          <div className="doc-after">
            <Legend />
            {m.demo ? <p className="attrib">Read from Solana devnet RPC. Coingecko does not index devnet tokens.</p> : <Attribution />}
          </div>
          <p className="tiny faint" style={{ marginTop: 10 }}>
            {STANDING_DISCLAIMER}
          </p>
        </div>
      </section>

      <section className="sec">
        <div className="wrap grid-2">
          <div>
            <h2>Claims Sworn can&apos;t check</h2>
            <p className="soft" style={{ marginTop: 8 }}>
              {cant.length ? "Nothing public settles these. Each says what would." : "Every claim in this filing could be checked."}
            </p>
            <ul className="docket fl-list">
              {cant.map((r) => (
                <li key={r!.claimId} style={{ padding: "12px 0" }}>
                  <div className="small" style={{ fontWeight: 600 }}>
                    §{v.claims[r!.claimId]?.section} <a href={`#${r!.claimId}`}>{r!.headline}</a>
                  </div>
                  <div className="small soft">{r!.note ?? r!.shows}</div>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2>Struck by the guard</h2>
            <p className="soft" style={{ marginTop: 8 }}>
              {struck.length ? `The reader proposed ${struck.length} claim${struck.length === 1 ? "" : "s"} that the guard threw out. They are never ruled.` : "The guard struck nothing in this filing."}
            </p>
            <ul className="docket fl-list">
              {struck.map((c) => {
                const failed = c.guard.checks.filter((k) => !k.ok);
                return (
                  <li key={c.id} style={{ padding: "12px 0" }}>
                    <div className="typed" style={{ fontSize: 14, lineHeight: "21px", overflowWrap: "anywhere" }}>
                      <s>{c.quote.length > 160 ? c.quote.slice(0, 157) + "…" : c.quote}</s>
                    </div>
                    <div className="tiny soft">
                      Read as {c.type.replace(/_/g, " ")}. Struck: {failed.map((k) => (k.note ? k.note : k.rule)).join("; ")}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      {(findings?.topHolders || findings?.supplyBreakdown) && (
        <section className="sec">
          <div className="wrap grid-2">
            {findings?.topHolders && (
              <div>
                <h2>Large holders the filing doesn&apos;t name</h2>
                <p className="soft" style={{ marginTop: 8 }}>
                  Coingecko&apos;s top {findings.topHolders.checked} holders of {m.ticker}, against every wallet this filing declares: {findings.topHolders.declaredInTop} of them are declared. Below, each holder of 1% or more that the filing doesn&apos;t name. This is not a finding of wrongdoing: most are exchanges, pools or custodians. A plain wallet with no Coingecko label is one the issuer may want to explain.
                </p>
                {findings.topHolders.undeclared.length ? (
                  <div className="table-scroll"><table className="table small" style={{ marginTop: 10 }}>
                    <thead>
                      <tr>
                        <th>Rank</th>
                        <th>Holder</th>
                        <th>Share</th>
                        <th>Kind</th>
                      </tr>
                    </thead>
                    <tbody>
                      {findings.topHolders.undeclared.map((h: any) => (
                        <tr key={h.address}>
                          <td className="num">{h.rank}</td>
                          <td style={{ overflowWrap: "anywhere" }}>
                            <a href={explorerAccount(h.address)}>{short(h.address, 4)}</a>
                            {h.label ? ` (${h.label})` : ""}
                          </td>
                          <td className="num">{h.percent.toFixed(2)}%</td>
                          <td>{h.ask ? "Plain wallet, no label" : h.owner === "11111111111111111111111111111111" ? "Plain wallet" : "Program account (pool, vault or custody)"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                ) : (
                  <p className="small" style={{ marginTop: 8 }}>
                    No undeclared holder of 1% or more.
                  </p>
                )}
                <p className="tiny soft">Source: Coingecko top holders, {fmtDateTimeUtc(findings.topHolders.at)}.</p>
              </div>
            )}
            {findings?.supplyBreakdown && (
              <div>
                <h2>Declared wallets and Coingecko&apos;s supply breakdown</h2>
                <p className="soft" style={{ marginTop: 8 }}>
                  The filing declares {findings.supplyBreakdown.declared.length} wallet{findings.supplyBreakdown.declared.length === 1 ? "" : "s"} holding {fmtInt(findings.supplyBreakdown.declaredSum)} {m.ticker} now. Coingecko&apos;s supply breakdown lists {findings.supplyBreakdown.cgWallets} non-circulating wallet{findings.supplyBreakdown.cgWallets === 1 ? "" : "s"}
                  {findings.supplyBreakdown.cgNonCirculating !== null ? ` and ${fmtInt(findings.supplyBreakdown.cgNonCirculating)} ${m.ticker} non-circulating` : ""}.
                </p>
                {findings.supplyBreakdown.cgWallets === 0 && (
                  <p className="small" style={{ marginTop: 8 }}>
                    The declared wallets above are exactly what a data provider needs to compute non-circulating supply. Sworn publishes every filing&apos;s declared wallets as JSON at <a href="/api/declared-wallets">/api/declared-wallets</a>, so they can be supplied to data providers.
                  </p>
                )}
                <p className="tiny soft">Source: Coingecko supply breakdown, {fmtDateTimeUtc(findings.supplyBreakdown.at)}.</p>
              </div>
            )}
          </div>
        </section>
      )}

      {v.doc.unplaced.length > 0 && (
        <section className="sec">
          <div className="wrap">
            <h2>Ruled but not placed in the text</h2>
            <p className="soft">These claims passed the guard, but their quote spans a layout the page can&apos;t underline.</p>
            <ul>
              {v.doc.unplaced.map((id) => (
                <li key={id} className="small">
                  {v.claims[id]?.quote}: {v.rulings[id] ? `${VERDICT_LONG[v.rulings[id]!.verdict]}, ${v.rulings[id]!.headline}` : "not ruled"}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="sec">
        <div className="wrap grid-2">
          <div>
            <h2>Notices for this filing</h2>
            {mine.length ? (
              <ul className="docket fl-list">
                {mine.map((n) => (
                  <li key={n.id} style={{ padding: "12px 0", display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                    {n.underReview ? <Stamp verdict="under_review" id={n.id} small /> : n.status === "withdrawn" || n.status === "cured" ? <span className="pill">{n.status === "cured" ? "Cured" : "Withdrawn"}</span> : <Stamp verdict={n.kind} id={n.claimId} small />}
                    <Link href={`/notices/${n.id}`} className="fl-nlink">
                      Notice {n.id}
                      {n.underReview ? ", under review" : n.section ? `, §${n.section}` : ""}
                    </Link>
                    <span className="small soft">{n.underReview ? "Published after a hand check and 48 hours' notice to the issuer." : n.shows.length > 120 ? n.shows.slice(0, 117) + "…" : n.shows}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="soft" style={{ marginTop: 8 }}>
                No notices. Nothing in this filing differs from the chain, fails its own arithmetic, or has changed since it was filed.
              </p>
            )}
            <h3 style={{ marginTop: 28 }}>Replies from the issuer</h3>
            <p className="small soft">
              None yet. <ReplyHow /> <Link href="/about#reply">How Sworn asks issuers to explain</Link>.
            </p>
          </div>
          <div>
            <h2>Versions and earlier runs</h2>
            <p className="soft" style={{ marginTop: 8 }}>
              One version of this filing is stored, filed {fmtDateLong(m.filedDate)} and fetched {fmtDateLong(m.fetched)}. When the issuer files a new version, the changes show here as insertions and strikes.
            </p>
            {history.length > 0 && (
              <table className="table" style={{ marginTop: 10 }}>
                <thead>
                  <tr>
                    <th>Earlier run</th>
                    <th>Verdicts then</th>
                  </tr>
                </thead>
                <tbody>
                  {history.slice(0, 6).map((h) => (
                    <tr key={h.ruledAt}>
                      <td className="num">{fmtDateTimeUtc(h.ruledAt)}</td>
                      <td>
                        <Strip marks={h.verdicts.map((x) => x[1] as Verdict)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <h3 style={{ marginTop: 28 }}>Seal and proof</h3>
            <p className="small">
              Every ruling above is a leaf of seal {seal?.id ?? "(none yet)"}
              {seal ? `, root ${seal.root.slice(0, 16)}…` : ""}. The Merkle proof of each ruling is in <a href={`/api/rulings/${slug}`}>/api/rulings/{slug}</a>.
            </p>
            {row?.supplyNow ? (
              <p className="small soft">
                Supply on chain at the last run: {fmtInt(row.supplyNow)} {m.ticker}. Sworn keeps its own daily snapshot of the mint, labelled as its own data.
              </p>
            ) : null}
          </div>
        </div>
      </section>
    </>
  );
}
