import Link from "next/link";
import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { PageHead } from "@/components/ui/PageHead";
import { Attribution } from "@/components/ui/Attribution";
import { I } from "@/components/ui/Icons";
import { ReplyHow } from "@/components/ReplyHow";
import { NoticeInbox, type InboxRow } from "@/components/notices/NoticeInbox";
import type { Notice } from "@/lib/core/types";
import { contactEmail } from "@/lib/core/notices";
import { getNotices } from "@/lib/server/data";

export const revalidate = 60;
export const metadata: Metadata = { title: "Notices", description: "A notice is filed when a ruling asks the issuer for an explanation. Replies are free and published next to the notice." };

const clip = (s: string, n = 150) => {
  const t = s.charAt(0).toUpperCase() + s.slice(1);
  return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : t;
};

function row(n: Notice): InboxRow {
  const status = n.status ?? "open";
  const closed = status === "withdrawn" || status === "cured";
  const group: InboxRow["group"] = n.underReview ? "review" : n.demo ? "demo" : closed ? "closed" : "open";
  const line = n.underReview
    ? "What it says is published after a hand check and 48 hours' notice to the issuer."
    : closed
      ? clip((n.withdrawnReason ?? "").replace(/^(Withdrawn|Cured):\s*/i, ""))
      : clip(n.finding ?? n.shows ?? "");
  return {
    id: n.id,
    formerId: n.formerId,
    issuer: n.issuer,
    ticker: n.ticker,
    section: n.underReview ? "" : n.section,
    kind: n.underReview ? null : n.kind,
    group,
    closedWord: status === "cured" ? "Cured" : status === "withdrawn" ? "Withdrawn" : undefined,
    line,
    at: (closed ? n.withdrawnAt : null) ?? n.createdAt,
    rule: n.underReview ? "" : n.rule,
  };
}

export default async function NoticesPage() {
  const every = await getNotices();
  const real = every.filter((n) => !n.demo);
  const demo = every.filter((n) => n.demo);
  const stats = [
    { label: "Under review", n: real.filter((n) => n.underReview).length, c: "var(--v-review)" },
    { label: "Open and published", n: real.filter((n) => !n.underReview && (n.status ?? "open") === "open").length, c: "var(--v-differs)" },
    { label: "Withdrawn, with the reason", n: real.filter((n) => n.status === "withdrawn").length, c: "var(--v-cant)" },
    { label: "Demonstration runs", n: demo.length, c: "var(--v-breached)" },
    { label: "Ever deleted", n: 0, c: "var(--tx-5)" },
  ];
  const mail = contactEmail();
  return (
    <>
      <PageHead
        variant="ledger"
        kicker="Notice docket"
        title="Notices"
        lede="A notice is filed when a ruling asks the issuer for an explanation. It compares the filing with public data; it does not accuse anyone, and its wording comes from a fixed template, never from the model."
        side={
          <>
            <a className="btn btn-sm btn-ghost" href="/api/notices">
              <I name="code" />
              JSON
            </a>
            <Link className="btn btn-sm btn-ghost" href="/about#reply">
              <I name="book" />
              Notice policy
            </Link>
          </>
        }
      />
      <section className="pg-band">
        <div className="wrap">
          <dl className="pg-stats" style={{ "--n": 5 } as CSSProperties}>
            {stats.map((s) => (
              <div key={s.label}>
                <dt>
                  <i className="d" style={{ "--c": s.c } as CSSProperties} aria-hidden="true" />
                  {s.label}
                </dt>
                <dd>{s.n}</dd>
              </div>
            ))}
          </dl>
          <NoticeInbox rows={every.map(row)} replyNote="Replies are free, and each one is published next to the notice it answers." />
          <p className="nt-reply-line">
            <I name="inbox" />
            <span>
              <ReplyHow lead="Replies are free." mail={mail} />
            </span>
          </p>
        </div>
      </section>

      <section className="pg-sec" aria-labelledby="how-h">
        <div className="wrap">
          <div className="pg-h2">
            <h2 id="how-h">How a notice is handled</h2>
            <p>Each step is the same for every issuer, and nothing a notice says about a real issuer is public before the hand check and the 48 hours.</p>
          </div>
          <ol className="nt-flow">
            <li>
              <span className="ic">
                <I name="gavel" />
              </span>
              <b>Filed by rule</b>
              <p>A ruling of Differs, Breached or Doesn&apos;t add up files a notice from a fixed template. Changed since filing files one only when a move crosses the roles the filing gives its wallets.</p>
            </li>
            <li>
              <span className="ic">
                <I name="eye" />
              </span>
              <b>Checked by hand</b>
              <p>Until then it is listed as Under review with its number and filing only, here and in the API, with no post text.</p>
            </li>
            <li>
              <span className="ic">
                <I name="bell" />
              </span>
              <b>Issuer told, 48 hours</b>
              <p>The issuer is sent the notice and has 48 hours before it is published. A reply is free and is published next to it.</p>
            </li>
            <li>
              <span className="ic">
                <I name="seal" />
              </span>
              <b>Sealed, never deleted</b>
              <p>A notice is sealed on Solana devnet. If its ruling stops standing it is withdrawn with the reason, and the withdrawal is sealed too.</p>
            </li>
          </ol>
          <div className="nt-two">
            <div>
              <h3 className="h3">How notices reach people</h3>
              <p>
                Every notice is on this page and in <a className="ln" href="/api/notices">/api/notices</a> as JSON. A published notice carries a post of at most 270 characters built from its fields: who, which section, what the chain shows and what is asked, with no tags.
              </p>
            </div>
            <div>
              <h3 className="h3">How fast they arrive</h3>
              <p>
                Notices about real issuers come from the hourly run. The watcher follows the demonstration lock on devnet, and each demonstration notice records its measured time from the transaction to the seal; <Link className="ln" href="/demo">the demonstration page</Link> keeps every run.
              </p>
            </div>
          </div>
          <div className="pg-attrib">
            <Attribution />
          </div>
        </div>
      </section>
    </>
  );
}
