import Link from "next/link";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { NoticeCard } from "@/components/NoticeCard";
import { Docket } from "@/components/Docket";
import { Attribution } from "@/components/Attribution";
import { STANDING_DISCLAIMER } from "@/lib/core/types";
import { getNotices } from "@/lib/server/data";
import type { Notice } from "@/lib/core/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Notices", description: "Every claim that differs from the chain, doesn't add up, or changed since filing." };

const KINDS: { k: Notice["kind"] | "" | "withdrawn" | "under_review"; label: string }[] = [
  { k: "", label: "All" },
  { k: "under_review", label: "Under review" },
  { k: "differs", label: "Differs" },
  { k: "doesnt_add_up", label: "Doesn't add up" },
  { k: "changed", label: "Changed since filing" },
  { k: "breached", label: "Breached" },
  { k: "withdrawn", label: "Withdrawn" },
];

export default async function NoticesPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  const origin = await siteOrigin();
  const every = (await getNotices()).map((n) => ({ ...n, xText: n.xText.replace("https://sworn.example", origin) }));
  // Demonstration notices: only the latest is listed here; every run is on /demo and in /api/notices.
  const latestDemo = every.find((n) => n.demo);
  const all = every.filter((n) => !n.demo || n === latestDemo);
  const olderDemo = every.filter((n) => n.demo).length - (latestDemo ? 1 : 0);
  const match = (n: Notice, k: string) => (k === "under_review" ? !!n.underReview : k === "withdrawn" ? n.status === "withdrawn" : !n.underReview && n.kind === k && (n.status ?? "open") === "open");
  // open notices about real issuers first, then withdrawn ones, then the demonstration; newest first inside each
  const rank = (n: Notice) => (n.demo ? 2 : (n.status ?? "open") !== "open" ? 1 : 0);
  const list = (kind ? all.filter((n) => match(n, kind)) : all).slice().sort((a, b) => rank(a) - rank(b));
  const count = (k: string) => (k ? all.filter((n) => match(n, k)).length : all.length);
  const real = all.filter((n) => !n.demo);
  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <div className="pg-head solo">
            <div>
              <h1>Notices</h1>
              <p className="lede">
                A notice is filed for every claim that differs from the chain, doesn&apos;t add up by the filing&apos;s own numbers, or has changed since it was filed. Each one asks the issuer to explain; none is an accusation. The wording comes from a fixed template, never from the model.
              </p>
            </div>
          </div>
          <Docket
            className="pg-docket"
            head="Notices on the register"
            items={[
              { n: real.filter((n) => (n.status ?? "open") === "open").length, label: "open, under review until a hand check", tone: "find" },
              { n: real.filter((n) => n.status === "withdrawn").length, label: "withdrawn, with the reason" },
              { n: every.filter((n) => n.demo).length, label: "demonstration runs on devnet", href: "/demo" },
              { n: 0, label: "ever deleted" },
            ]}
          />
          <nav className="reg-chips" aria-label="Filter notices">
            {KINDS.map((x) => (
              <Link key={x.k} href={x.k ? `/notices?kind=${x.k}` : "/notices"} className="chip" aria-current={(kind ?? "") === x.k ? "page" : undefined} aria-pressed={(kind ?? "") === x.k}>
                {x.label} <span className="faint">{count(x.k)}</span>
              </Link>
            ))}
          </nav>
          {olderDemo > 0 && (
            <p className="small soft">
              Only the latest demonstration notice is listed. The {olderDemo} earlier one{olderDemo === 1 ? "" : "s"}, one per staged breach on devnet, {olderDemo === 1 ? "is" : "are"} on <Link href="/demo">the demonstration page</Link> and in <a href="/api/notices">/api/notices</a>.
            </p>
          )}
          <div className="nt-list">
            {list.length ? (
              list.map((n) => <NoticeCard key={n.id} n={n} />)
            ) : (
              <div className="paper pad">
                No notice of this kind. <Link href="/notices">Show every notice</Link>.
              </div>
            )}
          </div>
          <div className="pg-attrib">
            <Attribution />
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap split">
          <div>
            <h2>How notices reach people</h2>
            <p className="soft">
              Every notice is on this page and in <a href="/api/notices">/api/notices</a> as JSON. Each carries a post of at most 270 characters built from its fields: who, which section, what the chain shows and what is asked, with no tags. A notice about a real issuer stays under review until a hand check and 48 hours&apos; notice to the issuer: until then only its number and filing are listed, here and in the API, and there is no post text.
            </p>
          </div>
          <div>
            <h2>How fast they arrive</h2>
            <p className="soft">
              Notices about real issuers come from the hourly run. The watcher follows the demonstration lock on devnet, and each demonstration notice shows its measured time from the transaction to the notice and the seal; <Link href="/demo">the demonstration page</Link> keeps the timings of every run.
            </p>
            <p className="small">
              <Link href="/about#reply">How Sworn asks issuers to explain</Link>
            </p>
          </div>
        </div>
        <div className="wrap">
          <p className="tiny faint" style={{ marginTop: 28 }}>
            {STANDING_DISCLAIMER}
          </p>
        </div>
      </section>
    </>
  );
}

async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3101";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return process.env.SITE_URL || `${proto}://${host}`;
}
