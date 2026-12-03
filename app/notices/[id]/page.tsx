import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getFiling, getNotices } from "@/lib/server/data";
import { fmtDateTimeUtc } from "@/lib/core/numbers";
import { explorerTx, sourceName, writtenBy } from "@/lib/view/ui";
import { contactEmail } from "@/lib/core/notices";
import { ReplyHow } from "@/components/ReplyHow";
import { SITE_URL } from "@/app/_lib/site";
import { postable, type Notice } from "@/lib/core/types";
import { Attribution } from "@/components/ui/Attribution";
import { Copy } from "@/components/ui/Copy";
import { I, type IconName } from "@/components/ui/Icons";
import { Dot, Pill, Tile } from "@/components/ui/verdict";

export const revalidate = 60;

export async function generateStaticParams() {
  return (await getNotices()).map((n) => ({ id: n.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const n = (await getNotices()).find((x) => x.id === id);
  // under review or withdrawn: kept out of search results (also sent as X-Robots-Tag by middleware.ts)
  const hide = !n || n.underReview || n.status === "withdrawn";
  return { title: `Notice ${id}`, robots: hide ? { index: false, follow: true } : undefined };
}

const KIND_LINE: Record<Notice["kind"], string> = {
  differs: "The filing differs from the chain. An explanation is requested.",
  breached: "A commitment in the filing was broken later. An explanation is requested.",
  doesnt_add_up: "The filing's own numbers don't add up. An explanation is requested.",
  changed: "The chain changed after the filing. An explanation is requested.",
};
const secs = (ms?: number) => (typeof ms === "number" ? `${(ms / 1000).toFixed(1)} s` : "");
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const since = (a?: string, b?: string) => (a && b ? new Date(a).getTime() - new Date(b).getTime() : undefined);

export default async function NoticePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = (await getNotices()).find((x) => x.id === id);
  if (!found) notFound();
  if (found.underReview) return <UnderReviewPage n={found} />;
  const mail = contactEmail();
  const f = await getFiling(found.slug);
  const r = f?.rulings?.rulings.find((x) => x.claimId === found.claimId);
  // an open notice always shows the ruling it rests on now: finding, what the chain shows, hash
  const status = found.status ?? "open";
  const open = status === "open";
  const n = { ...found, xText: found.xText.replace("https://sworn.example", SITE_URL), ...(open && r ? { finding: r.headline, shows: r.shows, rulingHash: r.rulingHash ?? found.rulingHash } : {}) };
  const cured = status === "cured";
  const closed = status === "withdrawn" || cured;
  const closedWord = cured ? "Cured" : "Withdrawn";
  const post = postable(n);

  // the record: every dated event, sorted, then where it stands now
  const events: { at: string | null; text: ReactNode; c: string; ic: IconName; now?: boolean }[] = [];
  if (f?.meta.filedDate) events.push({ at: f.meta.filedDate + "T00:00:00Z", text: `${n.issuer}'s filing is dated.`, c: "var(--tx-4)", ic: "doc" });
  if (n.latency?.txAt) events.push({ at: n.latency.txAt, text: "The transaction confirmed on devnet.", c: "var(--v-breached)", ic: "lock" });
  events.push({ at: n.createdAt, text: `Notice ${n.id} filed under ${n.rule}.`, c: "var(--v-differs)", ic: "gavel" });
  if (n.seal?.tx)
    events.push({
      at: n.seal.at ?? n.createdAt,
      text: (
        <>
          Sealed on Solana devnet in a <a href={explorerTx(n.seal.tx, "devnet")}>memo transaction</a>.
        </>
      ),
      c: "var(--accent)",
      ic: "seal",
    });
  if (r) events.push({ at: r.checkedAt, text: `Latest ruling under ${r.rule}: ${r.headline}.`, c: "var(--tx-3)", ic: "check" });
  if (n.revisedAt && n.revision && status !== "withdrawn") events.push({ at: n.revisedAt, text: `Revised: ${n.revision}`, c: "var(--tx-3)", ic: "doc" });
  if (closed && n.withdrawnAt) events.push({ at: n.withdrawnAt, text: `${closedWord}: ${(n.withdrawnReason ?? "").replace(/^(Withdrawn|Cured):\s*/i, "")}`, c: cured ? "var(--v-holds)" : "var(--v-cant)", ic: cured ? "check" : "x" });
  events.sort((a, b) => (a.at! < b.at! ? -1 : 1));
  if (open)
    events.push({
      at: null,
      now: true,
      c: "var(--v-review)",
      ic: "clock",
      text: n.demo ? "Demonstration: published at once." : n.review === "checked" ? `Checked by hand. Issuer notified: ${n.issuerNotifiedAt ? fmtDateTimeUtc(n.issuerNotifiedAt) : "not yet"}.` : "Awaiting the hand check, then 48 hours' notice to the issuer, before anyone posts it.",
    });

  const tx = n.latency?.txAt;
  const lat = n.latency?.ms && tx ? [
    { k: "Watcher saw it", v: secs(Math.max(0, since(n.latency.detectedAt, tx) ?? 0)) },
    { k: "Notice filed", v: secs(since(n.latency.noticeAt, tx)) },
    { k: "Seal confirmed", v: secs(n.latency.ms) },
  ] : null;

  return (
    <div className="wrap nd">
      <nav className="ph-crumb nd-crumb" aria-label="Breadcrumb">
        <Link href="/notices">Notices</Link>
        <span className="sep" aria-hidden="true">/</span>
        <span aria-current="page">{n.id}</span>
      </nav>
      <div className="nd-grid">
        <article className="nd-main">
          <div className="nd-kicker">
            <span className="mono">{n.id}</span>
            {n.formerId ? <span className="faint">filed as {n.formerId}</span> : null}
            {closed ? (
              <span className="pill">
                <Dot c={cured ? "var(--v-holds)" : "var(--v-cant)"} />
                {closedWord}
              </span>
            ) : (
              <Pill v={n.kind} />
            )}
            {n.demo ? <span className="nd-demo">Demonstration</span> : null}
          </div>
          <h1 className="nd-title">
            {n.issuer} ({n.ticker}), §{n.section}
          </h1>
          <p className="nd-sub">
            {closed ? (cured ? "The staged breach was put back, so this notice is marked cured. It stays listed, with the cure." : "This notice was withdrawn when its ruling stopped standing. It stays listed, with the reason.") : KIND_LINE[n.kind]} {writtenBy({ authoredBy: n.authoredBy, issuer: n.issuer, demo: n.demo })}.
          </p>

          {closed ? (
            <div className={`nd-callout${cured ? " ok" : ""}`}>
              <I name={cured ? "check" : "x"} />
              <div>
                <b>{cured ? "How it was cured" : "Why it was withdrawn"}</b>
                <p>{cap((n.withdrawnReason ?? "").replace(/^(Withdrawn|Cured):\s*/i, ""))}</p>
                {n.withdrawalSeal?.tx ? (
                  <p className="nd-callout-s">
                    {cured ? "Cure" : "Withdrawal"} sealed on Solana devnet in <a href={explorerTx(n.withdrawalSeal.tx, "devnet")}>{n.withdrawalSeal.tx.slice(0, 8)}…</a>
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="nd-cmp">
            <div>
              <p className="nd-k">The filing says</p>
              <blockquote>{n.said}</blockquote>
            </div>
            <div>
              <p className="nd-k">{closed ? "What the notice said the chain showed" : "The chain and the numbers show"}</p>
              <p>{n.shows}</p>
            </div>
          </div>

          {lat ? (
            <div className="nd-lat" aria-label="Measured on the worker from the transaction's confirmation">
              {lat.map((x) => (
                <div key={x.k}>
                  <span>{x.k}</span>
                  <b>{x.v}</b>
                </div>
              ))}
              <p>Measured on the worker from the transaction&apos;s confirmation.</p>
            </div>
          ) : null}

          {post.ok && !closed ? (
            <div className="code nd-post">
              <div className="code-bar">
                <span>Post text, {n.xText.length} characters</span>
                <span className="r">
                  <Copy text={n.xText} label="Copy the post" />
                </span>
              </div>
              <pre>{n.xText}</pre>
            </div>
          ) : !closed ? (
            <p className="nd-why">
              <I name="clock" />
              {post.why}
            </p>
          ) : null}

          <section className="nd-sec" aria-labelledby="ex-h">
            <h2 id="ex-h">Exhibits</h2>
            {r?.exhibits.length ? (
              <ol className="nd-ex">
                {r.exhibits.map((e, i) => (
                  <li key={i}>
                    <span className="nd-ex-n">{i + 1}</span>
                    <div>
                      <b>{e.label}</b>
                      <span>
                        {sourceName(e.source, n.demo ? "devnet" : undefined)}
                        {e.at ? `, ${fmtDateTimeUtc(e.at)}` : ""}
                        {typeof e.ms === "number" ? `, ${e.ms} ms` : ""}
                      </span>
                      {e.excerpt ? <span className="nd-exc">{e.excerpt.length > 220 ? e.excerpt.slice(0, 219) + "…" : e.excerpt}</span> : null}
                      {e.sha256 ? <code className="nd-sha">sha256 {e.sha256.slice(0, 16)}…</code> : null}
                    </div>
                    {e.explorer ? (
                      <a className="btn btn-xs" href={e.explorer}>
                        <I name="ext" />
                        Explorer
                      </a>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="nd-p">This notice rests on the filing&apos;s own numbers; the arithmetic is the exhibit.</p>
            )}
            <Link className="tlink" href={`/filings/${n.slug}#${n.claimId}`}>
              The full ruling with every call <I name="arrow" />
            </Link>
          </section>

          <section className="nd-sec" aria-labelledby="act-h">
            <h2 id="act-h">Activity</h2>
            <ol className="nd-tl">
              {events.map((ev, i) => (
                <li key={i} className={ev.now ? "now" : undefined}>
                  <span className="ic" style={{ color: ev.c }}>
                    <I name={ev.ic} />
                  </span>
                  <span className="tx">{ev.text}</span>
                  <time>{ev.at ? fmtDateTimeUtc(ev.at) : "Now"}</time>
                </li>
              ))}
            </ol>
          </section>

          <section className="nd-sec" aria-labelledby="rep-h">
            <h2 id="rep-h">Reply from {n.issuer}</h2>
            <div className="nd-reply">
              <I name="inbox" />
              <p>
                {n.demo ? "None: this is Sworn's own demonstration token." : "None yet."} <ReplyHow mail={mail} />
              </p>
            </div>
            {n.demo || n.underReview ? null : (
              <p className="nd-onchain">
                <a className="btn btn-ghost btn-sm" href={`https://dial.to/?action=${encodeURIComponent(`solana-action:${SITE_URL}/api/actions/reply/${n.id}`)}`} rel="noopener">
                  <I name="seal" />
                  Reply on-chain
                </a>{" "}
                <span className="faint tiny">
                  The issuer signs a short devnet memo with its own wallet; it is public and tagged to this notice. <a className="ln" href={`/api/actions/reply/${n.id}`}>The action card as JSON</a>.
                </span>
              </p>
            )}
          </section>
          <div className="pg-attrib">{n.demo ? <p className="attrib">Read from Solana devnet RPC. Coingecko does not index devnet tokens.</p> : <Attribution />}</div>
        </article>

        <aside className="nd-side" aria-label="Properties">
          <dl className="nd-props">
            <dt>Status</dt>
            <dd>
              <Dot c={closed ? (cured ? "var(--v-holds)" : "var(--v-cant)") : "var(--v-review)"} />
              {closed ? closedWord : n.demo ? "Published" : n.review === "checked" ? "Checked by hand" : "Awaiting hand check"}
            </dd>
            <dt>Verdict</dt>
            <dd>
              {closed ? <Dot c="var(--v-cant)" /> : <Dot v={n.kind} />}
              {closed ? "No longer stands" : ({ differs: "Differs", breached: "Breached", doesnt_add_up: "Doesn't add up", changed: "Changed since filing" } as const)[n.kind]}
            </dd>
            <dt>Rule</dt>
            <dd>
              <span className="c-rule">{n.rule}</span>
            </dd>
            <dt>Filing</dt>
            <dd>
              <Tile ticker={n.ticker} />
              <Link href={`/filings/${n.slug}`}>{n.issuer}</Link>
            </dd>
            <dt>Filed</dt>
            <dd>{fmtDateTimeUtc(n.createdAt)}</dd>
            {n.issuerNotifiedAt ? (
              <>
                <dt>Issuer told</dt>
                <dd>{fmtDateTimeUtc(n.issuerNotifiedAt)}</dd>
              </>
            ) : null}
            <dt>Ruling hash</dt>
            <dd className="nd-hash">
              <code title={n.rulingHash}>{n.rulingHash.slice(0, 12)}…</code>
              <Copy text={n.rulingHash} label="Copy" />
            </dd>
            <dt>Seal</dt>
            <dd>{n.seal?.tx ? <a href={explorerTx(n.seal.tx, "devnet")}>{n.seal.tx.slice(0, 10)}… on devnet</a> : "In the hourly devnet root"}</dd>
          </dl>
          <div className="nd-side-links">
            <Link className="btn btn-sm btn-ghost" href={`/filings/${n.slug}#${n.claimId}`}>
              <I name="doc" />
              Open the ruling
            </Link>
            <a className="btn btn-sm btn-ghost" href="/api/notices">
              <I name="code" />
              JSON
            </a>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** A notice about a real issuer before its hand check: its number and filing, nothing more. */
function UnderReviewPage({ n }: { n: Notice }) {
  const steps = [
    { k: "Filed", v: fmtDateTimeUtc(n.createdAt), s: "done" },
    { k: "Hand check", v: "Pending", s: "now" },
    { k: "Issuer notified", v: n.issuerNotifiedAt ? fmtDateTimeUtc(n.issuerNotifiedAt) : "Not yet", s: n.issuerNotifiedAt ? "done" : "" },
    { k: "Published", v: "48 hours after the issuer is notified", s: "" },
  ];
  return (
    <div className="wrap nd nd-review">
      <nav className="ph-crumb nd-crumb" aria-label="Breadcrumb">
        <Link href="/notices">Notices</Link>
        <span className="sep" aria-hidden="true">/</span>
        <span aria-current="page">{n.id}</span>
      </nav>
      <div className="nd-grid">
        <article className="nd-main">
          <div className="nd-kicker">
            <span className="mono">{n.id}</span>
            <Pill v="under_review" />
          </div>
          <h1 className="nd-title">
            {n.issuer} ({n.ticker})
          </h1>
          <p className="nd-sub">
            A notice is filed when a ruling asks the issuer for an explanation. Sworn does not publish what a notice about a real issuer says until it has been checked by hand and the issuer has had 48 hours to reply. {writtenBy({ authoredBy: n.authoredBy, issuer: n.issuer, demo: false })}.
          </p>
          <ol className="nd-steps" aria-label="Where this notice is in review">
            {steps.map((s) => (
              <li key={s.k} className={s.s}>
                <span className="ic" aria-hidden="true">
                  {s.s === "done" ? <I name="check" /> : s.s === "now" ? <i className="d" style={{ ["--c" as string]: "var(--v-review)" }} /> : null}
                </span>
                <b>{s.k}</b>
                <span>{s.v}</span>
              </li>
            ))}
          </ol>
          <section className="nd-sec">
            <h2>Are you the issuer, or do you know this filing?</h2>
            <div className="nd-reply">
              <I name="inbox" />
              <p>
                <ReplyHow mail={contactEmail()} />
              </p>
            </div>
          </section>
          <p className="nd-p">
            The rest of the filing&apos;s rulings are on <Link className="ln" href={`/filings/${n.slug}`}>its register page</Link>.
          </p>
        </article>
        <aside className="nd-side" aria-label="Properties">
          <dl className="nd-props">
            <dt>Status</dt>
            <dd>
              <Dot v="under_review" />
              Under review
            </dd>
            <dt>Filing</dt>
            <dd>
              <Tile ticker={n.ticker} />
              <Link href={`/filings/${n.slug}`}>{n.issuer}</Link>
            </dd>
            <dt>Received</dt>
            <dd>{fmtDateTimeUtc(n.createdAt)}</dd>
            <dt>Issuer told</dt>
            <dd>{n.issuerNotifiedAt ? fmtDateTimeUtc(n.issuerNotifiedAt) : "Not yet"}</dd>
          </dl>
        </aside>
      </div>
    </div>
  );
}
