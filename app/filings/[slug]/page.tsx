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
import { VERDICT_LONG, explorerAccount, short } from "@/lib/view/ui";
import type { Verdict } from "@/lib/core/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const v = await filingView(slug);
  if (!v) return { title: "Filing not found" };
  return { title: `${v.meta.issuer} (${v.meta.ticker}) ruling`, description: `Every claim in the ${v.meta.issuer} Token Transparency Filing of ${fmtDateLong(v.meta.filedDate)}, ruled against Coingecko and Solana.` };
}


export default async function FilingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const v = await filingView(slug);
  if (!v) notFound();
  const [seal, notices, history, reg] = await Promise.all([sealLite(), getNotices(), getHistory(v.meta.filingId), getRegister()]);
  const set = v.rulings ? Object.values(v.rulings).filter(Boolean) : [];
  const counts = (v.claims && set.reduce((m, r) => ((m[r!.verdict] = (m[r!.verdict] ?? 0) + 1), m), {} as Record<Verdict, number>)) || {};
  const summary = (Object.entries(counts) as [Verdict, number][])
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${n} ${VERDICT_LONG[k]}`)
    .join(", ");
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
  const authored = (m as any).authoredBy as string | undefined;

  const caption = (
    <div className="caption">
      <div className="matter">
        In the matter of the {m.issuer} token ({m.ticker})
      </div>
      <div className="lines">
        Register No. {String(no).padStart(4, "0")}. Token Transparency Filing ({m.framework} v{m.ttfVersion}), filed {fmtDateLong(m.filedDate)}
        {authored === "Blockworks" ? ", prepared by Blockworks from public sources" : ", filed by the issuer"}.
        <br />
        Mint <a href={explorerAccount(m.mint)}>{short(m.mint, 6)}</a>, Coingecko id <a href={`https://www.coingecko.com/en/coins/${m.coingeckoId}`}>{m.coingeckoId}</a>. Publisher&apos;s completeness note: {m.gaps}.
        <br />
        {v.doc.order.length} claims ruled{ruledAt ? ` at ${fmtDateTimeUtc(ruledAt)}` : ""}: {summary || "none yet"}. <a href={m.sourceUrl}>Read the filing as published</a>.
      </div>
    </div>
  );
  const closing = (
    <div style={{ borderTop: "1px solid var(--hair)", paddingTop: 20, marginTop: 8 }}>
      <SealBlock seal={seal} rulingHashes={v.doc.order.map((id) => ({ claimId: id, ruling: v.rulings[id] as any })).filter((x) => x.ruling)} />
    </div>
  );

  return (
    <>
      <section className="section" style={{ paddingTop: 32 }}>
        <div className="wrap">
          <p className="small" style={{ marginBottom: 6 }}>
            <Link href="/register">The register</Link> / {m.issuer}
          </p>
          <h1>
            {m.issuer} ({m.ticker}): ruling
          </h1>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center", margin: "12px 0 24px" }}>
            {row && <Strip marks={row.strip} />}
            <span className="small soft">
              {summary}
              {v.rulings && row?.priceUsd ? `. Priced at ${fmtUsd(row.priceUsd)} per ${m.ticker} (Coingecko).` : "."}
            </span>
          </div>
          <details className="tmpl" style={{ marginBottom: 16 }} open>
            <summary>Jump to a claim</summary>
            <ul className="claim-index" style={{ marginTop: 8 }}>
              {v.doc.order.map((id) => {
                const r = v.rulings[id];
                const c = v.claims[id];
                return r ? (
                  <li key={id}>
                    <a href={`#${id}`}>
                      <span className="s">§{c?.section}</span>
                      <Stamp verdict={r.verdict} id={id} small />
                      <span className="h">{r.headline.length > 60 ? r.headline.slice(0, 57) + "…" : r.headline}</span>
                    </a>
                  </li>
                ) : null;
              })}
            </ul>
          </details>
          <FilingDoc doc={v.doc} claims={v.claims} rulings={v.rulings} letters={v.letters} slug={slug} caption={caption} closing={closing} />
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginTop: 16 }}>
            <Legend />
            <Attribution />
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap grid-2">
          <div>
            <h2>Claims Sworn can&apos;t check</h2>
            <p className="soft" style={{ marginTop: 8 }}>
              {cant.length ? "Nothing public settles these. Each says what would." : "Every claim in this filing could be checked."}
            </p>
            <ul className="docket">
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
            <ul className="docket">
              {struck.map((c) => {
                const failed = c.guard.checks.filter((k) => !k.ok);
                return (
                  <li key={c.id} style={{ padding: "12px 0" }}>
                    <div className="typed" style={{ fontSize: 14, lineHeight: "21px" }}>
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

      {v.doc.unplaced.length > 0 && (
        <section className="section">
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

      <section className="section">
        <div className="wrap grid-2">
          <div>
            <h2>Notices for this filing</h2>
            {mine.length ? (
              <ul className="docket" style={{ marginTop: 8 }}>
                {mine.map((n) => (
                  <li key={n.id} style={{ padding: "12px 0", display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                    <Stamp verdict={n.kind} id={n.claimId} small />
                    <Link href={`/notices/${n.id}`}>
                      Notice {n.id}, §{n.section}
                    </Link>
                    <span className="small soft">{n.shows.length > 120 ? n.shows.slice(0, 117) + "…" : n.shows}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="soft" style={{ marginTop: 8 }}>
                No notices. Nothing in this filing differs from the chain, fails its own arithmetic, or has changed since it was filed.
              </p>
            )}
            <h3 style={{ marginTop: 28 }}>Replies</h3>
            <p className="small soft">
              No reply yet. An issuer replies by signing a memo with the declared wallet named in a notice, so a reply is authenticated by the very wallet in question. <Link href="/about#reply">How the right of reply works</Link>.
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
