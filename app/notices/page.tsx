import Link from "next/link";
import type { Metadata } from "next";
import { NoticeList } from "@/components/NoticeList";
import { SITE_URL } from "@/app/_lib/site";
import { Docket } from "@/components/Docket";
import { Attribution } from "@/components/Attribution";
import { ReplyHow } from "@/components/ReplyHow";
import { STANDING_DISCLAIMER, type Notice } from "@/lib/core/types";
import { getNotices } from "@/lib/server/data";

export const revalidate = 60;
export const metadata: Metadata = { title: "Notices", description: "A notice is filed when a ruling asks the issuer for an explanation. Replies are free and published next to the notice." };

export default async function NoticesPage() {
  const every = (await getNotices()).map((n) => ({ ...n, xText: n.xText.replace("https://sworn.example", SITE_URL) }));
  // Demonstration notices: only the latest is listed here; every run is on /demo and in /api/notices.
  const latestDemo = every.find((n) => n.demo);
  const all = every.filter((n) => !n.demo || n === latestDemo);
  const olderDemo = every.filter((n) => n.demo).length - (latestDemo ? 1 : 0);
  // open notices about real issuers first, then withdrawn ones, then the demonstration; newest first inside each
  const rank = (n: Notice) => (n.demo ? 2 : (n.status ?? "open") !== "open" ? 1 : 0);
  const list = all.slice().sort((a, b) => rank(a) - rank(b));
  const real = all.filter((n) => !n.demo);
  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <div className="pg-head solo">
            <div>
              <h1>Notices</h1>
              <p className="lede">
                A notice is filed when a ruling asks the issuer for an explanation. It is a comparison of the filing with public data, not an accusation, and its wording comes from a fixed template, never from the model. A notice about a real issuer is published only after a hand check and 48 hours&apos; notice to the issuer. <ReplyHow lead="Replies are free." />
              </p>
            </div>
          </div>
          <Docket
            className="pg-docket"
            head="Notices on the register"
            items={[
              { n: real.filter((n) => n.underReview).length, label: "under review, published after a hand check", tone: "find" },
              ...(real.some((n) => !n.underReview && (n.status ?? "open") === "open") ? [{ n: real.filter((n) => !n.underReview && (n.status ?? "open") === "open").length, label: "open and published" }] : []),
              { n: real.filter((n) => n.status === "withdrawn").length, label: "withdrawn, with the reason" },
              { n: every.filter((n) => n.demo).length, label: "demonstration runs on devnet", href: "/demo" },
              { n: 0, label: "ever deleted" },
            ]}
          />
          {olderDemo > 0 && (
            <p className="small soft">
              Only the latest demonstration notice is listed. The {olderDemo} earlier one{olderDemo === 1 ? "" : "s"}, one per staged breach on devnet, {olderDemo === 1 ? "is" : "are"} on <Link href="/demo">the demonstration page</Link> and in <a href="/api/notices">/api/notices</a>.
            </p>
          )}
          <NoticeList notices={list} />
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
