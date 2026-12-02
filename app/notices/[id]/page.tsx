import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { NoticeCard } from "@/components/NoticeCard";
import { getFiling, getNotices } from "@/lib/server/data";
import { fmtDateTimeUtc } from "@/lib/core/numbers";
import { explorerTx, sourceName } from "@/lib/view/ui";
import { Attribution } from "@/components/Attribution";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return { title: `Notice ${id}` };
}

export default async function NoticePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const origin = await siteOrigin();
  const found = (await getNotices()).find((x) => x.id === id);
  if (!found) notFound();
  const n = { ...found, xText: found.xText.replace("https://sworn.example", origin) };
  const f = await getFiling(n.slug);
  const r = f?.rulings?.rulings.find((x) => x.claimId === n.claimId);
  // the certificate of record: every dated event, sorted, then where it stands now
  const events: { at: string | null; text: React.ReactNode; now?: boolean }[] = [];
  if (f?.meta.filedDate) events.push({ at: f.meta.filedDate + "T00:00:00Z", text: `${n.issuer}'s filing is dated.` });
  if (n.latency?.txAt) events.push({ at: n.latency.txAt, text: "The transaction confirmed on devnet." });
  events.push({ at: n.createdAt, text: `Notice ${n.id} filed under ${n.rule}.` });
  if (n.seal?.tx) events.push({ at: n.seal.at ?? n.createdAt, text: <>Notice sealed on Solana devnet: <a href={explorerTx(n.seal.tx, "devnet")}>memo transaction</a>.</> });
  if (r) events.push({ at: r.checkedAt, text: `Latest ruling under ${r.rule}: ${r.headline}.` });
  if (n.status === "withdrawn" && n.withdrawnAt) events.push({ at: n.withdrawnAt, text: `Withdrawn: ${n.withdrawnReason}` });
  events.sort((a, b) => (a.at! < b.at! ? -1 : 1));
  if (n.status !== "withdrawn") events.push({ at: null, now: true, text: n.demo ? "Demonstration: published at once." : n.review === "checked" ? "Checked by hand." : "Awaiting the hand check, then 48 hours' notice to the issuer, before anyone posts it." });
  return (
    <section className="page-top">
      <div className="wrap">
        <p className="crumb">
          <Link href="/notices">Notices</Link> / {n.id}
        </p>
        <NoticeCard n={n} full slot={r?.slot ?? null} />
        <p className="small soft nt-lede">
          {n.status === "withdrawn" ? "This notice was withdrawn when its ruling stopped standing. It stays listed, with the reason." : `An explanation is requested from ${n.issuer}. This is a comparison of the filing with public data, not an accusation.`}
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
              None yet. A reply desk that shows the issuer&apos;s answer here is planned and not built. Until then an issuer can write to Sworn, and any correction is logged in public. <Link href="/about#reply">How Sworn asks issuers to explain</Link>.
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
