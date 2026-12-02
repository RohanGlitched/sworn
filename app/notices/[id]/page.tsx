import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { NoticeCard } from "@/components/NoticeCard";
import { getFiling, getNotices } from "@/lib/server/data";
import { fmtDateTimeUtc } from "@/lib/core/numbers";
import { explorerTx, sourceName } from "@/lib/view/ui";
import { Attribution } from "@/components/Attribution";
import { CONTACT_URL } from "@/lib/core/notices";
import type { Notice } from "@/lib/core/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const n = (await getNotices()).find((x) => x.id === id);
  // a notice under review is not for search engines until it has been checked by hand
  return { title: `Notice ${id}`, robots: !n || n.underReview ? { index: false, follow: false } : undefined };
}

export default async function NoticePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const origin = await siteOrigin();
  const found = (await getNotices()).find((x) => x.id === id);
  if (!found) notFound();
  if (found.underReview) return <UnderReviewPage n={found} />;
  const f = await getFiling(found.slug);
  const r = f?.rulings?.rulings.find((x) => x.claimId === found.claimId);
  // an open notice always shows the ruling it rests on now: finding, what the chain shows, hash
  const open = (found.status ?? "open") === "open";
  const n = { ...found, xText: found.xText.replace("https://sworn.example", origin), ...(open && r ? { finding: r.headline, shows: r.shows, rulingHash: r.rulingHash ?? found.rulingHash } : {}) };
  // the certificate of record: every dated event, sorted, then where it stands now
  const events: { at: string | null; text: React.ReactNode; now?: boolean }[] = [];
  if (f?.meta.filedDate) events.push({ at: f.meta.filedDate + "T00:00:00Z", text: `${n.issuer}'s filing is dated.` });
  if (n.latency?.txAt) events.push({ at: n.latency.txAt, text: "The transaction confirmed on devnet." });
  events.push({ at: n.createdAt, text: `Notice ${n.id} filed under ${n.rule}.` });
  if (n.seal?.tx) events.push({ at: n.seal.at ?? n.createdAt, text: <>Notice sealed on Solana devnet: <a href={explorerTx(n.seal.tx, "devnet")}>memo transaction</a>.</> });
  if (r) events.push({ at: r.checkedAt, text: `Latest ruling under ${r.rule}: ${r.headline}.` });
  if (n.revisedAt && n.revision) events.push({ at: n.revisedAt, text: `Revised: ${n.revision}` });
  if (n.status === "withdrawn" && n.withdrawnAt) events.push({ at: n.withdrawnAt, text: `Withdrawn: ${n.withdrawnReason}` });
  if (n.status === "cured" && n.withdrawnAt) events.push({ at: n.withdrawnAt, text: n.withdrawnReason ?? "Cured." });
  events.sort((a, b) => (a.at! < b.at! ? -1 : 1));
  if (open) events.push({ at: null, now: true, text: n.demo ? "Demonstration: published at once." : n.review === "checked" ? `Checked by hand. Issuer notified: ${n.issuerNotifiedAt ? fmtDateTimeUtc(n.issuerNotifiedAt) : "not yet"}.` : "Awaiting the hand check, then 48 hours' notice to the issuer, before anyone posts it." });
  return (
    <section className="page-top">
      <div className="wrap">
        <p className="crumb">
          <Link href="/notices">Notices</Link> / {n.id}
        </p>
        <NoticeCard n={n} full slot={r?.slot ?? null} />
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
              None yet. A reply is free. An issuer can write on <a href={CONTACT_URL}>the project&apos;s GitHub issues</a>; the reply is published here and any correction is logged in public. <Link href="/about#reply">How Sworn asks issuers to explain</Link>.
            </p>
          </div>
        </div>
        <div className="pg-attrib">{n.demo ? <p className="attrib">Read from Solana devnet RPC. Coingecko does not index devnet tokens.</p> : <Attribution />}</div>
      </div>
    </section>
  );
}

async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3101";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return process.env.SITE_URL || `${proto}://${host}`;
}

/** A notice about a real issuer before its hand check: its number and filing, nothing more. */
function UnderReviewPage({ n }: { n: Notice }) {
  return (
    <section className="page-top">
      <div className="wrap">
        <p className="crumb">
          <Link href="/notices">Notices</Link> / {n.id}
        </p>
        <NoticeCard n={n} full />
        <p className="small soft nt-lede">
          Sworn does not publish what a notice about a real issuer says until it has been checked by hand and the issuer has had 48 hours to reply. The filing&apos;s rulings are on <Link href={`/filings/${n.slug}`}>its register page</Link>.
        </p>
      </div>
    </section>
  );
}
