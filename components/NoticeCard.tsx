"use client";
import Link from "next/link";
import { useState } from "react";
import { postable, STANDING_DISCLAIMER, type Notice } from "@/lib/core/types";
import { ReplyHow } from "./ReplyHow";
import { fmtDateTimeUtc } from "@/lib/core/numbers";
import { explorerTx, rotFor, writtenBy } from "@/lib/view/ui";
import { Stamp } from "./Stamp";

const KIND_LINE: Record<Notice["kind"], string> = {
  differs: "The filing differs from the chain. Explanation requested.",
  breached: "A commitment in the filing was breached. Explanation requested.",
  doesnt_add_up: "The filing's own numbers don't add up. Explanation requested.",
  changed: "The chain changed after the filing. Explanation requested.",
};
const TITLE: Record<Notice["kind"], string> = {
  differs: "Notice of discrepancy",
  breached: "Notice of breach",
  doesnt_add_up: "Notice of discrepancy in the filing's own numbers",
  changed: "Notice of change since filing",
};

const since = (a?: string, b?: string) => (a && b ? new Date(a).getTime() - new Date(b).getTime() : 0);
const secs = (ms?: number) => (typeof ms === "number" ? `${(ms / 1000).toFixed(1)} s` : "");

/** A notice as the paper itself. In a list the whole sheet opens the notice; on its own page it carries the heading. */
export function NoticeCard({ n, full, slot, mail = null }: { n: Notice; full?: boolean; slot?: number | null; mail?: string | null }) {
  const [copied, setCopied] = useState(false);
  if (n.underReview) return <UnderReview n={n} full={full} mail={mail} />;
  const cured = n.status === "cured";
  const withdrawn = n.status === "withdrawn" || cured;
  const closedWord = cured ? "Cured" : "Withdrawn";
  const post = postable(n);
  const H = full ? "h1" : "h2";
  return (
    <article className={`paper paper-pad notice${full ? " is-full" : " is-list"}${withdrawn ? " is-withdrawn" : ""}`} id={full ? undefined : n.id}>
      <header className="nt-cap">
        <div className="nt-cap-text">
          <p className="nt-no">
            {withdrawn ? <b className="nt-closed">{closedWord}.</b> : null}
            {withdrawn ? TITLE[n.kind].replace(/^Notice/, "notice") : TITLE[n.kind]}, No. {n.id}
            {n.formerId ? <span className="faint"> (filed as {n.formerId})</span> : null}
            {n.demo ? <span className="ribbon-demo">Demonstration</span> : null}
          </p>
          <H className="nt-title">
            {full ? (
              <>In the matter of the {n.issuer} token ({n.ticker}), §{n.section}</>
            ) : (
              <Link href={`/notices/${n.id}`} className="nt-hit">
                {n.issuer} ({n.ticker}), §{n.section}
              </Link>
            )}
          </H>
          <p className="tiny soft">
            {withdrawn ? `${closedWord} ${n.withdrawnAt ? fmtDateTimeUtc(n.withdrawnAt) : ""}.` : KIND_LINE[n.kind]} {writtenBy({ authoredBy: n.authoredBy, issuer: n.issuer, demo: n.demo })}.
          </p>
        </div>
        <div className="nt-stamps">
          {withdrawn ? (
            <span className="stamp v-changed nt-filed" style={{ ["--rot" as any]: `${rotFor(n.id)}deg` }}>
              {closedWord}
            </span>
          ) : (
            <Stamp verdict={n.kind} id={n.claimId} />
          )}
          <span className="stamp small v-holds nt-filed" style={{ ["--rot" as any]: `${-rotFor(n.id + "f") - 2}deg` }}>
            <span>
              Filed {fmtDateTimeUtc(n.createdAt).replace(/^(\d+ \w+) \d{4}, /, "$1, ")}
              {slot ? <small>Slot {slot.toLocaleString("en-US")}</small> : null}
            </span>
          </span>
        </div>
      </header>
      {withdrawn ? (
        <div className="note-box">
          <strong>{cured ? "How it was cured." : "Why it was withdrawn."}</strong> {(n.withdrawnReason ?? "").replace(/^(Withdrawn|Cured):\s*/i, "")}
          {n.withdrawalSeal?.tx ? (
            <>
              {" "}
              {cured ? "Cure" : "Withdrawal"} sealed on devnet in <a href={explorerTx(n.withdrawalSeal.tx, "devnet")}>{n.withdrawalSeal.tx.slice(0, 8)}…</a>.
            </>
          ) : null}
        </div>
      ) : null}
      <div className="nt-said">
        <div>
          <p className="nt-k">The filing says</p>
          <p className="typed">{n.said}</p>
        </div>
        <div>
          <p className="nt-k">{withdrawn ? "What the notice said the chain showed" : "The chain and the numbers show"}</p>
          <p className="small">{n.shows}</p>
        </div>
      </div>
      {!withdrawn ? (
        <p className="note-box">
          {n.demo
            ? "Demonstration notice about Sworn's own devnet token, so it is published at once."
            : n.review === "checked"
              ? "Checked by hand."
              : "Awaiting a hand check. A notice about a real issuer leaves this register only after a hand check and 48 hours' notice to the issuer."}
        </p>
      ) : null}
      {n.revision && !withdrawn ? <p className="tiny soft">Revised: {n.revision}</p> : null}
      {n.latency?.ms && n.latency.txAt ? (
        <p className="small">
          Measured on the worker from the transaction&apos;s confirmation: watcher saw it in {secs(Math.max(0, since(n.latency.detectedAt, n.latency.txAt)))}, notice filed in {secs(since(n.latency.noticeAt, n.latency.txAt))}, seal confirmed in {secs(n.latency.ms)}.
        </p>
      ) : null}
      {post.ok && !withdrawn ? (
        <div className="nt-post">
          <p className="nt-k">Post text ({n.xText.length} characters)</p>
          <pre className="code">{n.xText}</pre>
          <div className="actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(n.xText);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                } catch {}
              }}
            >
              {copied ? "Copied" : "Copy the post"}
            </button>
            <Link className="btn btn-sm" href={`/filings/${n.slug}#${n.claimId}`}>
              Open the ruling and exhibits
            </Link>
          </div>
        </div>
      ) : (
        <div className="actions">
          {!withdrawn ? <span className="small soft">{post.why}</span> : null}
          <Link className="btn btn-sm" href={`/filings/${n.slug}#${n.claimId}`}>
            Open the ruling and exhibits
          </Link>
        </div>
      )}
      <p className="tiny soft nt-hash">
        Ruling hash <code className="code">{n.rulingHash}</code>.{" "}
        {n.seal?.tx ? (
          <>
            Notice sealed on Solana devnet in <a href={explorerTx(n.seal.tx, "devnet")}>{n.seal.tx.slice(0, 8)}…</a>.
          </>
        ) : (
          "Covered by the register's hourly root on devnet."
        )}
      </p>
      <p className="tiny soft">{STANDING_DISCLAIMER}</p>
    </article>
  );
}

/** A notice about a real issuer before its hand check: that it exists, when it was received, and where it is in review. */
function UnderReview({ n, full, mail }: { n: Notice; full?: boolean; mail: string | null }) {
  const H = full ? "h1" : "h2";
  const received = fmtDateTimeUtc(n.createdAt).replace(/^(\d+ \w+) \d{4}, /, "$1, ");
  return (
    <article className={`paper paper-pad notice is-review${full ? " is-full" : " is-list"}`} id={full ? undefined : n.id}>
      <header className="nt-cap">
        <div className="nt-cap-text">
          <p className="nt-no">Notice No. {n.id}</p>
          <H className="nt-title">
            {full ? (
              <>In the matter of the {n.issuer} token ({n.ticker})</>
            ) : (
              <Link href={`/notices/${n.id}`} className="nt-hit">
                {n.issuer} ({n.ticker}), under review
              </Link>
            )}
          </H>
          <p className="tiny soft">
            What it says is published after a hand check and 48 hours&apos; notice to the issuer. {writtenBy({ authoredBy: n.authoredBy, issuer: n.issuer, demo: false })}.
          </p>
        </div>
        <div className="nt-stamps">
          <span className="stamp v-under_review nt-filed nt-received" style={{ ["--rot" as any]: `${rotFor(n.id)}deg` }}>
            <span>
              <small>Received</small>
              Under review
              <small>{received}</small>
            </span>
          </span>
        </div>
      </header>
      <ol className="nt-steps" aria-label="Where this notice is in review">
        <li className="done">
          <b>Filed</b>
          <span>{fmtDateTimeUtc(n.createdAt)}</span>
        </li>
        <li className="now">
          <b>Hand check</b>
          <span>Pending</span>
        </li>
        <li className={n.issuerNotifiedAt ? "done" : undefined}>
          <b>Issuer notified</b>
          <span>{n.issuerNotifiedAt ? fmtDateTimeUtc(n.issuerNotifiedAt) : "Not yet"}</span>
        </li>
        <li>
          <b>Published</b>
          <span>48 hours after the issuer is notified</span>
        </li>
      </ol>
      {full ? (
        <p className="small nt-reply">
          Are you the issuer, or do you know this filing? <ReplyHow mail={mail} />
        </p>
      ) : null}
    </article>
  );
}
