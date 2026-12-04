import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { filingView } from "@/lib/server/view";
import { getHistory, getNotices, getRegister, getSeal } from "@/lib/server/data";
import { leafNode, proofFromNodes, sealNodes } from "@/lib/core/hash";
import { fmtDate, fmtDateLong, fmtDateTimeUtc, fmtInt, fmtUsd } from "@/lib/core/numbers";
import { explorerAccount, explorerTx, short } from "@/lib/view/ui";
import { STANDING_DISCLAIMER, type Ruling, type Verdict } from "@/lib/core/types";
import { rowTally } from "@/app/_lib/site";
import { CURRENT_RULE } from "@/app/_lib/rules";
import { AsFiled, type AfClaim } from "@/components/filing/AsFiled";
import { mergeGroups } from "@/lib/view/merge";
import { ReplyHow } from "@/components/ReplyHow";
import { Attribution } from "@/components/ui/Attribution";
import { I } from "@/components/ui/Icons";
import { Dot, ORDER, Pie, Strip, Tile, V } from "@/components/ui/verdict";
import { VerifySeal } from "@/components/ui/VerifySeal";
import { Copy } from "@/components/ui/Copy";
import { IssueShell, type NavItem } from "@/components/filing/IssueShell";
import { RulingView, type RulingCtx, type RulingItem } from "@/components/filing/RulingView";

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

/** Identical consecutive runs fold to one row: the newest, with how many and since when. */
function collapseRuns<T extends { ruledAt: string; verdicts: unknown[] }>(hist: T[]): { h: T; same: number; from: string }[] {
  const sig = (h: T) => JSON.stringify(h.verdicts.map((x) => (x as unknown[])[1]));
  const out: { h: T; same: number; from: string }[] = [];
  for (const h of hist) {
    const last = out[out.length - 1];
    if (last && sig(last.h) === sig(h)) {
      last.same++;
      if (h.ruledAt < last.from) last.from = h.ruledAt;
    } else out.push({ h, same: 1, from: h.ruledAt });
  }
  return out;
}

function struckGroups<T extends { id: string; guard: { checks: { ok: boolean; note?: string; rule: string }[] } }>(struck: T[]): { reason: string; items: T[] }[] {
  const m = new Map<string, T[]>();
  for (const c of struck) {
    const reason = c.guard.checks.filter((k) => !k.ok).map((k) => k.note || k.rule).join("; ") || "no reason recorded";
    m.set(reason, [...(m.get(reason) ?? []), c]);
  }
  return [...m].map(([reason, items]) => ({ reason, items })).sort((a, b) => b.items.length - a.items.length);
}

const sectOf = (c?: { section?: string | null; sub?: string | null } | null) => (c?.section ? `§${c.section}${c.sub ? (c.sub.startsWith("(") ? c.sub : `(${c.sub})`) : ""}` : "");

export default async function FilingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const v = await filingView(slug);
  if (!v) notFound();
  const [seal, notices, history, reg] = await Promise.all([getSeal(), getNotices(), getHistory(v.meta.filingId), getRegister()]);
  const m = v.meta;
  const row = reg.rows.find((r) => r.meta.slug === slug);
  const no =
    reg.rows
      .filter((r) => !r.meta.demo)
      .sort((a, b) => (a.meta.filedDate < b.meta.filedDate ? -1 : 1))
      .findIndex((r) => r.meta.slug === slug) + 1;

  // the gated rulings, in document order (a withheld one reads only "Under review (N-…)")
  // rulings with no claim in the filing (the Coingecko supply check, C-102) follow the filing's own claims
  const inDoc = new Set(v.doc.order);
  const order = [...v.doc.order, ...Object.keys(v.rulings).filter((id) => !inDoc.has(id))].filter((id) => v.rulings[id]);
  const set = order.map((id) => v.rulings[id]!) as Ruling[];
  const counts = set.reduce((acc, r) => ((acc[r.verdict] = (acc[r.verdict] ?? 0) + 1), acc), {} as Partial<Record<Verdict, number>>);
  const explainN = set.filter((r) => r.explanationRequested && r.verdict !== "under_review").length;
  const reviewN = counts.under_review ?? 0;
  const groups = mergeGroups(order, v.rulings, v.claims);
  const leads = order.filter((id) => !groups.follower.has(id));
  const alias: Record<string, string> = {};
  for (const [lead, all] of Object.entries(groups.lead)) for (const id of all) alias[id] = lead;

  const leaves = sealNodes(seal);
  // a claim held for hand-check appears only as a count: no quote, section, headline or notice id leaves this page
  const publicLeads = leads.filter((id) => v.rulings[id]!.verdict !== "under_review");
  const heldN = order.filter((id) => v.rulings[id]!.verdict === "under_review").length;
  const items: RulingItem[] = publicLeads.map((id) => {
    const r = v.rulings[id]!;
    const c = v.claims[id];
    const at = r.rulingHash ? leaves.indexOf(leafNode(r.rulingHash)) : -1;
    return {
      id,
      r,
      sect: sectOf(c),
      quote: c?.quote ?? r.said,
      group: groups.lead[id] ?? [id],
      proof: at >= 0 ? { index: at, count: leaves.length, steps: proofFromNodes(leaves, at) } : null,
    };
  });
  // the list groups claims by verdict, most serious first
  const navGroups = ORDER.filter((vd) => vd !== "under_review").map((vd) => ({
    v: vd,
    items: items
      .filter((x) => x.r.verdict === vd)
      .map((x): NavItem => ({ id: x.id, verdict: vd, rule: x.r.rule, sect: x.sect, headline: x.r.headline, n: x.group.length })),
  })).filter((g) => g.items.length);
  const shownOrder = navGroups.flatMap((g) => g.items.map((x) => x.id));
  const sortedItems = shownOrder.map((id) => items.find((x) => x.id === id)!);

  const authored = m.demo ? "written by Sworn as a demonstration" : m.authoredBy && m.authoredBy !== "Issuer" ? `prepared by ${m.authoredBy} from public sources` : "written by the issuer";
  const ctx: RulingCtx = {
    issuer: m.issuer,
    ticker: m.ticker,
    filedDate: m.filedDate,
    authored,
    sourceUrl: m.sourceUrl,
    cluster: m.cluster,
    seal: seal ? { id: seal.id, at: seal.at, tx: seal.tx, cluster: seal.cluster, root: seal.root } : null,
    current: CURRENT_RULE,
  };
  const struck = v.claimsFile?.struck ?? [];
  const mine = notices.filter((n) => n.slug === slug);
  const openN = mine.filter((n) => !n.demo && (n.underReview || (n.status ?? "open") === "open")).sort((a, b) => a.id.localeCompare(b.id));
  const findings = v.ruleSet?.findings;
  const inSeal = items.filter((x) => x.proof).length;
  const tally = row ? rowTally(row) : "";
  // the oldest time any claim here was ruled: the filing is only as fresh as its stalest ruling
  const times = set.map((r) => Date.parse(r.checkedAt)).filter((x) => !Number.isNaN(x));
  const ruledAt = times.length ? new Date(Math.min(...times)).toISOString() : (row?.ruledAt ?? v.ruleSet?.ruledAt ?? null);
  const newest = times.length ? new Date(Math.max(...times)).toISOString() : null;
  const behind = set.filter((r) => r.verdict !== "under_review" && CURRENT_RULE[r.rule] && r.ruleVersion < CURRENT_RULE[r.rule]).length;
  const afClaims: AfClaim[] = order
    .filter((id) => v.rulings[id]!.verdict !== "under_review" && v.claims[id]?.quote)
    .map((id) => ({ id: alias[id] ?? id, quote: v.claims[id]!.quote, verdict: v.rulings[id]!.verdict, headline: v.rulings[id]!.headline }));

  const lede = [
    explainN ? `${explainN} ${explainN === 1 ? "ruling asks" : "rulings ask"} the issuer to explain.` : "",
    reviewN ? `${reviewN} ${reviewN === 1 ? "claim is" : "claims are"} held for a hand check, published after 48 hours' notice to the issuer.` : "",
    counts.changed ? `${counts.changed} changed since filing, with nothing asked.` : "",
    !explainN && !reviewN ? "Nothing in it asks the issuer for an explanation." : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      <header className="fl-head">
        <div className="wrap">
          <nav className="ph-crumb" aria-label="Breadcrumb">
            <Link href="/register">Register</Link>
            <span className="sep" aria-hidden="true">
              /
            </span>
            <span aria-current="page">{m.issuer}</span>
          </nav>
          <div className="fl-head-row">
            <div className="fl-title">
              <Tile ticker={m.ticker} size="lg" />
              <div>
                <h1 className="h-page">
                  {m.issuer} <span className="tkr">{m.ticker}</span>
                </h1>
                <p className="lede">
                  {m.demo ? "Sworn's own demonstration filing on Solana devnet, outside the register's counts. " : ""}
                  {order.length} claims the reader found in the Token Transparency filing of {fmtDateLong(m.filedDate)}, ruled against Coingecko and the chain. {lede}
                </p>
              </div>
            </div>
            <div className="fl-head-act">
              <a className="btn btn-ghost btn-sm" href={m.sourceUrl} rel="noopener">
                <I name="doc" />
                {m.demo ? "About the demonstration" : "Filing on Blockworks"}
                <I name="ext" />
              </a>
              <a className="btn btn-ghost btn-sm" href={`/api/rulings/${slug}`}>
                <I name="code" />
                JSON
              </a>
            </div>
          </div>
          <div className="fl-meta">
            <span className="pill lg">
              <Pie counts={counts} />
              {order.length} claims
            </span>
            {ORDER.filter((k) => counts[k]).map((k) => (
              <span key={k} className="pill">
                <Dot v={k} />
                {counts[k]} {V[k].n}
              </span>
            ))}
            <span className="chip">
              TTF {m.framework} v{m.ttfVersion}
            </span>
            <span className="chip">{m.demo ? "Demonstration" : `No. ${String(no).padStart(4, "0")}`}</span>
            {ruledAt ? (
              <span className="chip">
                <I name="clock" />
                {newest && ruledAt && Date.parse(newest) - Date.parse(ruledAt) > 30 * 60_000 ? `Checked ${fmtDateTimeUtc(ruledAt)} to ${fmtDateTimeUtc(newest)}` : `Checked ${fmtDateTimeUtc(ruledAt)}`}
              </span>
            ) : null}
          </div>
        </div>
      </header>

      {v.blocks?.length ? (
        <section className="fl-sec fl-sec-af" id="as-filed">
          <div className="wrap">
            <div className="fl-card">
              <div className="fl-card-h">
                <I name="doc" />
                <h2>As filed</h2>
                <span className="n">{afClaims.length} marked</span>
              </div>
              <p className="fl-card-p">
                {m.issuer}&apos;s filing as written. Each claim the reader found and Sworn has ruled is underlined in its verdict colour; the margin carries its ruling, and the box follows the claim you select below. The sentences are the issuer&apos;s, unedited.
              </p>
              <AsFiled blocks={v.blocks} claims={afClaims} issuer={m.issuer} initial={(sortedItems.find((x) => afClaims.some((c) => c.id === x.id)) ?? sortedItems[0])?.id ?? ""} />
            </div>
          </div>
        </section>
      ) : null}

      <section className="fl-body">
        <div className="wrap fl-grid">
          {sortedItems.length ? (
            <IssueShell groups={navGroups} alias={alias} total={order.length} held={heldN}>
              {sortedItems.map((it, i) => (
                <RulingView key={it.id} it={it} ctx={ctx} first={i === 0} />
              ))}
            </IssueShell>
          ) : (
            <div className="fl-main">
              <div className="empty">
                <b>Not ruled yet</b>This filing joins the register at the next run.
              </div>
            </div>
          )}

          <aside className="fl-rail" aria-label="About this filing">
            <div className="fl-rail-sec">
              <h2>Filing</h2>
              <dl className="kv">
                <dt>Issuer</dt>
                <dd className="wrap-ok">{m.issuer}</dd>
                <dt>Written by</dt>
                <dd className="wrap-ok">{m.demo ? "Sworn, as a demonstration" : m.authoredBy && m.authoredBy !== "Issuer" ? `${m.authoredBy}, from public sources` : m.issuer}</dd>
                <dt>Filed</dt>
                <dd>{fmtDate(m.filedDate)}</dd>
                <dt>Framework</dt>
                <dd>
                  TTF {m.framework} v{m.ttfVersion}
                </dd>
                <dt>Completeness</dt>
                <dd className="wrap-ok">{m.gaps}</dd>
                <dt>Fetched</dt>
                <dd>{fmtDate(m.fetched)}</dd>
              </dl>
              <a className="tlink" href={m.sourceUrl} rel="noopener">
                {m.demo ? "About the demonstration" : "Read it on Blockworks"}
                <I name="ext" />
              </a>
            </div>
            <div className="fl-rail-sec">
              <h2>Token</h2>
              <dl className="kv">
                <dt>Mint</dt>
                <dd>
                  <a className="ln mono" href={explorerAccount(m.mint, m.cluster)} rel="noopener">
                    {short(m.mint, 5)}
                  </a>
                </dd>
                {m.coingeckoId ? (
                  <>
                    <dt>Coingecko</dt>
                    <dd>
                      <a className="ln" href={`https://www.coingecko.com/en/coins/${m.coingeckoId}`} rel="noopener">
                        {m.coingeckoId}
                      </a>
                    </dd>
                  </>
                ) : null}
                {row?.priceUsd ? (
                  <>
                    <dt>Price</dt>
                    <dd>{fmtUsd(row.priceUsd)}</dd>
                  </>
                ) : null}
                {row?.supplyNow ? (
                  <>
                    <dt>Supply</dt>
                    <dd>
                      {fmtInt(row.supplyNow)} {m.ticker}
                    </dd>
                  </>
                ) : null}
                <dt>Network</dt>
                <dd>{m.cluster === "devnet" ? "Solana devnet" : "Solana mainnet"}</dd>
              </dl>
            </div>
            <div className="fl-rail-sec">
              <h2>This run</h2>
              <dl className="kv">
                <dt>Oldest check</dt>
                <dd className="wrap-ok">{ruledAt ? fmtDateTimeUtc(ruledAt) : "Not yet"}</dd>
                {behind ? (
                  <>
                    <dt>Rules</dt>
                    <dd className="wrap-ok">{behind} {behind === 1 ? "ruling is" : "rulings are"} behind the current rules, re-ruling queued</dd>
                  </>
                ) : null}
                {v.ruleSet?.runId ? (
                  <>
                    <dt>Run</dt>
                    <dd className="mono">{v.ruleSet.runId.replace(/^run-/, "")}</dd>
                  </>
                ) : null}
                <dt>Ruled</dt>
                <dd className="wrap-ok">{tally || `${order.length} claims`}</dd>
                <dt>Struck</dt>
                <dd>{struck.length ? `${struck.length} by the guard` : "Nothing"}</dd>
                <dt>Notices</dt>
                <dd>{mine.length ? `${mine.length} on this filing` : "None"}</dd>
              </dl>
            </div>
            <div className="fl-rail-sec">
              <h2>Seal</h2>
              {seal ? (
                <>
                  <dl className="kv">
                    <dt>Seal</dt>
                    <dd>{seal.id}</dd>
                    <dt>Covers</dt>
                    <dd>
                      {inSeal} of {items.length} here, {fmtInt(seal.count)} in all
                    </dd>
                    <dt>Root</dt>
                    <dd className="mono">{short(seal.root, 6)}</dd>
                    {seal.tx ? (
                      <>
                        <dt>Memo</dt>
                        <dd>
                          <a className="ln mono" href={explorerTx(seal.tx, seal.cluster)} rel="noopener">
                            {short(seal.tx, 5)}
                          </a>
                        </dd>
                      </>
                    ) : null}
                  </dl>
                  <a className="tlink" href="#seal">
                    Verify in your browser
                    <I name="arrow" />
                  </a>
                </>
              ) : (
                <p className="faint tiny">No seal yet.</p>
              )}
            </div>
          </aside>
        </div>
      </section>

      <section className="fl-sec">
        <div className="wrap fl-two">
          <div className="fl-card">
            <div className="fl-card-h">
              <I name="bell" />
              <h2>Notices for this filing</h2>
              <span className="n">{mine.length}</span>
            </div>
            {mine.length ? (
              <ul className="fl-notices">
                {mine.map((n) => {
                  const state = n.underReview ? "Under review" : n.status === "withdrawn" ? "Withdrawn" : n.status === "cured" ? "Cured" : "Open";
                  return (
                    <li key={n.id}>
                      <Link href={`/notices/${n.id}`}>
                        {n.underReview ? <Dot v="under_review" /> : n.status === "withdrawn" || n.status === "cured" ? <Dot c="var(--v-cant)" /> : <Dot v={n.kind} />}
                        <span className="id mono">{n.id}</span>
                        <span className="t">{n.underReview ? "Published after a hand check and 48 hours' notice to the issuer." : n.finding ?? (n.shows.length > 110 ? n.shows.slice(0, 107) + "…" : n.shows)}</span>
                        <span className="st">{state}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="fl-card-p">No notices. Nothing in this filing differs from the chain, fails its own arithmetic, or breaks a lock.</p>
            )}
            <div className="fl-reply">
              <b>Replies from the issuer</b>
              <p>
                None yet. <ReplyHow /> <Link className="ln" href="/about#reply">How Sworn asks issuers to explain</Link>.
              </p>
            </div>
          </div>

          <div className="fl-card">
            <div className="fl-card-h">
              <I name="layers" />
              <h2>Versions and earlier runs</h2>
              <span className="n">{history.length}</span>
            </div>
            <p className="fl-card-p">
              One version of this filing is stored, filed {fmtDateLong(m.filedDate)} and fetched {fmtDateLong(m.fetched)}. When the issuer files a new version, the changes show here.
            </p>
            {history.length ? (
              <ul className="fl-hist">
                {collapseRuns(history).slice(0, 8).map(({ h, same, from }) => {
                  const marks = h.verdicts.map((x) => x[1] as Verdict);
                  const c = marks.reduce((a, x) => ((a[x] = (a[x] ?? 0) + 1), a), {} as Partial<Record<Verdict, number>>);
                  return (
                    <li key={h.ruledAt}>
                      <span className="w num">{same > 1 ? `${fmtDateTimeUtc(from)} to ${fmtDateTimeUtc(h.ruledAt)}` : fmtDateTimeUtc(h.ruledAt)}</span>
                      <Strip marks={marks} max={16} />
                      <span className="c">
                        {ORDER.filter((k) => c[k] && k !== "holds" && k !== "cant_check")
                          .map((k) => (k === "under_review" ? `${c[k]} held for hand-check` : `${c[k]} ${V[k].n.toLowerCase()}`))
                          .join(", ") || `${c.holds ?? 0} hold`}
                        {same > 1 ? `, same in ${same} runs` : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        </div>
      </section>

      {struck.length || findings?.topHolders || findings?.supplyBreakdown ? (
        <section className="fl-sec">
          <div className="wrap fl-two">
            {findings?.topHolders ? (
              <div className="fl-card">
                <div className="fl-card-h">
                  <I name="users" />
                  <h2>Large holders the filing doesn&apos;t name</h2>
                </div>
                <p className="fl-card-p">
                  Coingecko&apos;s top {findings.topHolders.checked} holders of {m.ticker}, against every wallet this filing declares: {findings.topHolders.declaredInTop} of them are declared. Below, each holder of 1% or more that the filing doesn&apos;t name. This is not a finding of wrongdoing: most are exchanges, pools or custodians.
                </p>
                {findings.topHolders.undeclared.length ? (
                  <div className="tbl-wrap fl-tbl">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th className="n">Rank</th>
                          <th>Holder</th>
                          <th className="n">Share</th>
                          <th>Kind</th>
                        </tr>
                      </thead>
                      <tbody>
                        {findings.topHolders.undeclared.map((h: any) => (
                          <tr key={h.address}>
                            <td className="n">{h.rank}</td>
                            <td>
                              <a className="ln mono" href={explorerAccount(h.address)} rel="noopener">
                                {short(h.address, 4)}
                              </a>
                              {h.label ? <span className="faint"> {h.label}</span> : null}
                            </td>
                            <td className="n">{h.percent.toFixed(2)}%</td>
                            <td>{h.ask ? "Plain wallet, no label" : h.owner === "11111111111111111111111111111111" ? "Plain wallet" : "Program account"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="fl-card-p">No undeclared holder of 1% or more.</p>
                )}
                <p className="fl-src-line">Source: Coingecko top holders, {fmtDateTimeUtc(findings.topHolders.at)}.</p>
              </div>
            ) : null}
            {findings?.supplyBreakdown ? (
              <div className="fl-card">
                <div className="fl-card-h">
                  <I name="coins" />
                  <h2>Declared wallets and Coingecko&apos;s supply breakdown</h2>
                </div>
                <p className="fl-card-p">
                  The filing declares {findings.supplyBreakdown.declared.length} wallet{findings.supplyBreakdown.declared.length === 1 ? "" : "s"} holding {fmtInt(findings.supplyBreakdown.declaredSum)} {m.ticker} now. Coingecko&apos;s supply breakdown lists {findings.supplyBreakdown.cgWallets} non-circulating wallet{findings.supplyBreakdown.cgWallets === 1 ? "" : "s"}
                  {findings.supplyBreakdown.cgNonCirculating !== null ? ` and ${fmtInt(findings.supplyBreakdown.cgNonCirculating)} ${m.ticker} non-circulating` : ""}.
                </p>
                {findings.supplyBreakdown.declared.length ? (
                  <div className="tbl-wrap fl-tbl">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Declared wallet</th>
                          <th>Role</th>
                          <th className="n">Holds now</th>
                        </tr>
                      </thead>
                      <tbody>
                        {findings.supplyBreakdown.declared.slice(0, 8).map((w) => (
                          <tr key={w.address + w.role}>
                            <td>
                              <a className="ln mono" href={explorerAccount(w.address, m.cluster)} rel="noopener">
                                {short(w.address, 4)}
                              </a>
                            </td>
                            <td>{w.role}</td>
                            <td className="n">{w.balance === null ? "Unread" : fmtInt(w.balance)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {findings.supplyBreakdown.cgWallets === 0 ? (
                  <p className="fl-card-p">
                    The declared wallets are what a data provider needs to compute non-circulating supply. Sworn publishes every filing&apos;s declared wallets as JSON at{" "}
                    <a className="ln" href="/api/declared-wallets">
                      /api/declared-wallets
                    </a>
                    .
                  </p>
                ) : null}
                <p className="fl-src-line">Source: Coingecko supply breakdown, {fmtDateTimeUtc(findings.supplyBreakdown.at)}.</p>
              </div>
            ) : null}
            {struck.length ? (
              <div className="fl-card fl-struck-card">
                <div className="fl-card-h">
                  <I name="x" />
                  <h2>Struck by the guard</h2>
                  <span className="n">{struck.length}</span>
                </div>
                <p className="fl-card-p">The reader proposed these claims and the guard threw them out, because the quote, a number or an address isn&apos;t in the filing as written. They are never ruled.</p>
                <ul className="fl-struck">
                  {struckGroups(struck).map((g) => (
                    <li key={g.reason}>
                      <span>
                        <b>{g.items.length === 1 ? "1 claim" : `${g.items.length} claims`}</b>: {g.reason}
                      </span>
                      {g.items.slice(0, 3).map((c) => (
                        <s key={c.id}>
                          {c.quote.length > 140 ? c.quote.slice(0, 137) + "…" : c.quote} <em>{sectOf(c)}</em>
                        </s>
                      ))}
                      {g.items.length > 3 ? <span className="faint">and {g.items.length - 3} more, in the JSON</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="fl-sec" id="seal">
        <div className="wrap">
          <div className="fl-card fl-seal">
            <div className="fl-seal-l">
              <div className="fl-card-h">
                <I name="seal" />
                <h2>Seal and proof</h2>
              </div>
              <p className="fl-card-p">
                Each ruling on this page is hashed, and the hashes of every ruling on the register form one Merkle tree. Its root goes into a memo on Solana devnet. Your browser can recompute this filing&apos;s hashes and the root, and read the memo, without trusting Sworn&apos;s servers.
              </p>
              {openN.length ? (
                <p className="fl-card-p fl-open">
                  <b>Not final.</b> {openN.length === 1 ? `Notice ${openN[0].id} on this filing is` : `Notices ${openN.map((n) => n.id).join(", ")} on this filing are`} still open. Until {openN.length === 1 ? "it is" : "they are"} answered or closed, these rulings are Sworn&apos;s reading of the record at the time shown. A seal shows a ruling has not changed since; it does not make the ruling right.
                </p>
              ) : null}
              {seal ? (
                <dl className="kv">
                  <dt>Seal</dt>
                  <dd>
                    {seal.id}, {fmtInt(seal.count)} rulings
                  </dd>
                  <dt>Sealed</dt>
                  <dd>{fmtDateTimeUtc(seal.at)}</dd>
                  <dt>Root</dt>
                  <dd className="fl-hash">
                    <span className="mono">{seal.root}</span>
                    <Copy text={seal.root} label="Copy" />
                  </dd>
                  {seal.tx ? (
                    <>
                      <dt>Memo</dt>
                      <dd>
                        <a className="ln mono" href={explorerTx(seal.tx, seal.cluster)} rel="noopener">
                          {short(seal.tx, 8)}
                        </a>{" "}
                        <span className="faint">on Solana {seal.cluster === "devnet" ? "devnet" : seal.cluster}</span>
                      </dd>
                    </>
                  ) : null}
                </dl>
              ) : null}
            </div>
            <div className="fl-seal-r">
              <VerifySeal slug={slug} label={`Verify ${m.issuer} in your browser`} sealId={seal?.id ?? null} />
              <p className="faint tiny">
                Proofs for each ruling are in{" "}
                <a className="ln" href={`/api/rulings/${slug}`}>
                  /api/rulings/{slug}
                </a>
                . The seal is on devnet and written with Sworn&apos;s key, so keep the rulings you rely on to compare later.
              </p>
            </div>
          </div>
          <div className="fl-legal">
            {m.demo ? <p className="attrib">Read from Solana devnet RPC. Coingecko does not index devnet tokens.</p> : <Attribution />}
            <p>{STANDING_DISCLAIMER}</p>
          </div>
        </div>
      </section>
    </>
  );
}
