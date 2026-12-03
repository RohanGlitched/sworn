import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { NoticeCard } from "@/components/NoticeCard";
import { getFiling, getNotices } from "@/lib/server/data";
import { fmtDateTimeUtc } from "@/lib/core/numbers";
import { explorerTx, sourceName } from "@/lib/view/ui";
import { Attribution } from "@/components/Attribution";
import { contactEmail } from "@/lib/core/notices";
import { ReplyHow } from "@/components/ReplyHow";
import { SITE_URL } from "@/app/_lib/site";
import type { Notice } from "@/lib/core/types";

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

export default async function NoticePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = (await getNotices()).find((x) => x.id === id);
  if (!found) notFound();
  if (found.underReview) return <UnderReviewPage n={found} />;
  const mail = contactEmail();
  const f = await getFiling(found.slug);
  const r = f?.rulings?.rulings.find((x) => x.claimId === found.claimId);
  // an open notice always shows the ruling it rests on now: finding, what the chain shows, hash
  const open = (found.status ?? "open") === "open";
  const n = { ...found, xText: found.xText.replace("https://sworn.example", SITE_URL), ...(open && r ? { finding: r.headline, shows: r.shows, rulingHash: r.rulingHash ?? found.rulingHash } : {}) };
  // the certificate of record: every dated event, sorted, then where it stands now
  const events: { at: string | null; text: React.ReactNode; now?: boolean }[] = [];
  if (f?.meta.filedDate) events.push({ at: f.meta.filedDate + "T00:00:00Z", text: `${n.issuer}'s filing is dated.` });
  if (n.latency?.txAt) events.push({ at: n.latency.txAt, text: "The transaction confirmed on devnet." });
  events.push({ at: n.createdAt, text: `Notice ${n.id} filed under ${n.rule}.` });
  if (n.seal?.tx) events.push({ at: n.seal.at ?? n.createdAt, text: <>Notice sealed on Solana devnet: <a href={explorerTx(n.seal.tx, "devnet")}>memo transaction</a>.</> });
  if (r) events.push({ at: r.checkedAt, text: `Latest ruling under ${r.rule}: ${r.headline}.` });
  if (n.revisedAt && n.revision && n.status !== "withdrawn") events.push({ at: n.revisedAt, text: `Revised: ${n.revision}` });
  if (n.status === "withdrawn" && n.withdrawnAt) events.push({ at: n.withdrawnAt, text: `Withdrawn: ${(n.withdrawnReason ?? "").replace(/^Withdrawn:\s*/i, "")}` });
  if (n.status === "cured" && n.withdrawnAt) events.push({ at: n.withdrawnAt, text: n.withdrawnReason ?? "Cured." });
  events.sort((a, b) => (a.at! < b.at! ? -1 : 1));
  if (open) events.push({ at: null, now: true, text: n.demo ? "Demonstration: published at once." : n.review === "checked" ? `Checked by hand. Issuer notified: ${n.issuerNotifiedAt ? fmtDateTimeUtc(n.issuerNotifiedAt) : "not yet"}.` : "Awaiting the hand check, then 48 hours' notice to the issuer, before anyone posts it." });
  return (
    <section className="page-top">
      <div className="wrap">
        <p className="crumb">
          <Link href="/notices">Notices</Link> / {n.id}
        </p>
        <NoticeCard n={n} full slot={r?.slot ?? null} mail={mail} />
        <p className="small soft nt-lede">
          {n.status === "cured" ? "The demonstration breach was put back, so this notice is marked cured. It stays listed, with the cure." : n.status === "withdrawn" ? "This notice was withdrawn when its ruling stopped standing. It stays listed, with the reason." : `An explanation is requested from ${n.issuer}. This is a comparison of the filing with public data, not an accusation.`}
        </p>
        <div className="grid-2 nt-more">
          <div>
            <h2>Exhibits</h2>
            {r?.exhibits.length ? (
              <ul className="docket fl-list">
                {r.exhibits.map((e, i) => (
                  <li key={i} style={{ padding: "10px 0" }}>
                    <div className="small" style={{ fontWeight: 600 }}>
                      {i + 1}. {e.label}
                    </div>
                    <div className="tiny soft">
                      {sourceName(e.source, n.demo ? "devnet" : undefined)}
                      {e.at ? `, ${fmtDateTimeUtc(e.at)}` : ""}
                      {e.sha256 ? `, sha256 ${e.sha256.slice(0, 12)}…` : ""}
                    </div>
                    {e.explorer && (
                      <a className="tiny" href={e.explorer}>
                        Open on Solana Explorer
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="soft">This notice rests on the filing&apos;s own numbers; the arithmetic is the exhibit.</p>
            )}
            <p className="small">
              <Link href={`/filings/${n.slug}#${n.claimId}`}>The full ruling with every call</Link>
            </p>
          </div>
          <div>
            <h2>Certificate of record</h2>
            <p className="small soft">Everything that has happened to this notice, in time order.</p>
            <ol className="cert">
              {events.map((ev, i) => (
                <li key={i} className={ev.now ? "is-now" : undefined}>
                  <span className="cert-t small">{ev.at ? fmtDateTimeUtc(ev.at) : "Now"}</span>
                  <span className="small">{ev.text}</span>
                </li>
              ))}
            </ol>
            <h2 style={{ marginTop: 28 }}>Reply from {n.issuer}</h2>
            <p className="small soft" style={{ marginTop: 8 }}>
              None yet. <ReplyHow /> <Link href="/about#reply">How Sworn asks issuers to explain</Link>.
            </p>
          </div>
        </div>
        <div className="pg-attrib">{n.demo ? <p className="attrib">Read from Solana devnet RPC. Coingecko does not index devnet tokens.</p> : <Attribution />}</div>
      </div>
    </section>
  );
}

/** A notice about a real issuer before its hand check: its number and filing, nothing more. */
function UnderReviewPage({ n }: { n: Notice }) {
  return (
    <section className="page-top is-short">
      <div className="wrap">
        <p className="crumb">
          <Link href="/notices">Notices</Link> / {n.id}
        </p>
        <NoticeCard n={n} full mail={contactEmail()} />
        <p className="small soft nt-lede">
          A notice is filed when a ruling asks the issuer for an explanation. Sworn does not publish what a notice about a real issuer says until it has been checked by hand and the issuer has had 48 hours to reply. The rest of the filing&apos;s rulings are on <Link href={`/filings/${n.slug}`}>its register page</Link>.
        </p>
      </div>
    </section>
  );
}
