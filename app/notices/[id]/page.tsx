import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { NoticeCard } from "@/components/NoticeCard";
import { getFiling, getNotices } from "@/lib/server/data";
import { fmtDateTimeUtc } from "@/lib/core/numbers";
import { sourceName } from "@/lib/view/ui";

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
  return (
    <section className="section" style={{ paddingTop: 32 }}>
      <div className="wrap">
        <p className="small" style={{ marginBottom: 6 }}>
          <Link href="/notices">Notices</Link> / {n.id}
        </p>
        <h1 style={{ marginBottom: 20 }}>Notice {n.id}</h1>
        <NoticeCard n={n} full />
        <div className="grid-2" style={{ marginTop: 40 }}>
          <div>
            <h2>Exhibits</h2>
            {r?.exhibits.length ? (
              <ul className="docket" style={{ marginTop: 8 }}>
                {r.exhibits.map((e, i) => (
                  <li key={i} style={{ padding: "10px 0" }}>
                    <div className="small" style={{ fontWeight: 600 }}>
                      {i + 1}. {e.label}
                    </div>
                    <div className="tiny soft">
                      {sourceName(e.source)}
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
            <h2>Timeline</h2>
            <ol className="small" style={{ paddingLeft: 18, marginTop: 8 }}>
              {r && <li>Ruled under {r.rule} at {fmtDateTimeUtc(r.checkedAt)}.</li>}
              <li>Notice filed at {fmtDateTimeUtc(n.createdAt)}.</li>
              <li>{n.review === "checked" ? "Checked by hand." : "Waiting for the hand check before anyone posts it."}</li>
            </ol>
            <h2 style={{ marginTop: 28 }}>Reply</h2>
            <p className="small" style={{ marginTop: 8 }}>
              No reply yet. {n.issuer} can reply by signing a memo from the wallet named in the notice. The reply action comes in the next build; until then, replies sent to the register are published here with how they were verified.
            </p>
          </div>
        </div>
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
