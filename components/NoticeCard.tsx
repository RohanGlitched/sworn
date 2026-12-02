"use client";
import Link from "next/link";
import { useState } from "react";
import { authorLine, postable, STANDING_DISCLAIMER, type Notice } from "@/lib/core/types";
import { fmtDateTimeUtc } from "@/lib/core/numbers";
import { explorerTx } from "@/lib/view/ui";
import { Stamp } from "./Stamp";

const KIND_LINE: Record<Notice["kind"], string> = {
  differs: "The filing differs from the chain. Explanation requested.",
  breached: "A commitment in the filing was breached. Explanation requested.",
  doesnt_add_up: "The filing's own numbers don't add up. Explanation requested.",
  changed: "The chain changed after the filing. Explanation requested.",
};

const since = (a?: string, b?: string) => (a && b ? new Date(a).getTime() - new Date(b).getTime() : 0);
const secs = (ms?: number) => (typeof ms === "number" ? `${(ms / 1000).toFixed(1)} s` : "");

export function NoticeCard({ n, full }: { n: Notice; full?: boolean }) {
  const [copied, setCopied] = useState(false);
  const withdrawn = n.status === "withdrawn";
  const post = postable(n);
  return (
    <article className="paper paper-pad notice" id={n.id} style={withdrawn ? { opacity: 0.82 } : undefined}>
      <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        {withdrawn ? <span className="pill">Withdrawn</span> : <Stamp verdict={n.kind} id={n.claimId} />}
        <div>
          <div style={{ fontWeight: 700 }}>
            {full ? `Notice ${n.id}` : <Link href={`/notices/${n.id}`}>Notice {n.id}</Link>}: {n.issuer} ({n.ticker}), §{n.section}
            {n.demo ? <span className="ribbon-demo" style={{ marginLeft: 10 }}>Demonstration</span> : null}
          </div>
          <div className="tiny soft">
            Filed {fmtDateTimeUtc(n.createdAt)} under {n.rule}. {withdrawn ? `Withdrawn ${n.withdrawnAt ? fmtDateTimeUtc(n.withdrawnAt) : ""}.` : KIND_LINE[n.kind]}
          </div>
          <div className="tiny soft">{authorLine({ authoredBy: n.authoredBy, issuer: n.issuer, demo: n.demo })}.</div>
        </div>
      </div>
      {withdrawn ? (
        <div className="note-box" style={{ marginTop: 16 }}>
          <strong>Why it was withdrawn.</strong> {n.withdrawnReason}
          {n.withdrawalSeal?.tx ? (
            <>
              {" "}
              Withdrawal sealed on devnet in <a href={explorerTx(n.withdrawalSeal.tx, "devnet")}>{n.withdrawalSeal.tx.slice(0, 8)}…</a>.
            </>
          ) : null}
        </div>
      ) : null}
      <div className="grid-2" style={{ marginTop: 16, gap: 20 }}>
        <div>
          <div className="small soft" style={{ fontWeight: 600 }}>
            The filing says
          </div>
          <p className="typed" style={{ fontSize: 14.5, lineHeight: "22px", margin: "4px 0 0", overflowWrap: "anywhere" }}>
            {n.said}
          </p>
        </div>
        <div>
          <div className="small soft" style={{ fontWeight: 600 }}>
            {withdrawn ? "What the notice said the chain showed" : "The chain and the numbers show"}
          </div>
          <p className="small" style={{ margin: "4px 0 0", overflowWrap: "anywhere" }}>
            {n.shows}
          </p>
        </div>
      </div>
      {!withdrawn ? (
        <div className="note-box" style={{ marginTop: 16 }}>
          {n.demo
            ? "Demonstration notice about Sworn's own devnet token, so it is published at once."
            : n.review === "checked"
              ? "Checked by hand."
              : "Awaiting a hand check. A notice about a real issuer leaves this register only after a hand check and 48 hours' notice to the issuer."}
        </div>
      ) : null}
      {(n as { revision?: string }).revision ? <p className="tiny soft" style={{ marginTop: 10 }}>Revised: {(n as { revision?: string }).revision}</p> : null}
      {n.latency?.ms && n.latency.txAt ? (
        <p className="small" style={{ marginTop: 12 }}>
          Measured on the worker from the transaction&apos;s confirmation: watcher saw it in {secs(Math.max(0, since(n.latency.detectedAt, n.latency.txAt)))}, notice filed in {secs(since(n.latency.noticeAt, n.latency.txAt))}, seal confirmed in {secs(n.latency.ms)}.
        </p>
      ) : null}
      {post.ok && !withdrawn ? (
        <div style={{ marginTop: 14 }}>
          <div className="small soft" style={{ fontWeight: 600 }}>
            Post text ({n.xText.length} characters)
          </div>
          <pre className="code" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {n.xText}
          </pre>
          <div className="actions" style={{ marginTop: 8 }}>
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
        <div className="actions" style={{ marginTop: 14 }}>
          {!withdrawn ? <span className="small soft">{post.why}</span> : null}
          <Link className="btn btn-sm" href={`/filings/${n.slug}#${n.claimId}`}>
            Open the ruling and exhibits
          </Link>
        </div>
      )}
      <p className="tiny soft" style={{ marginTop: 12, marginBottom: 0, overflowWrap: "anywhere" }}>
        Ruling hash <code className="code">{n.rulingHash}</code>
        {n.seal?.tx ? (
          <>
            {" "}
            · notice sealed on Solana devnet in <a href={explorerTx(n.seal.tx, "devnet")}>{n.seal.tx.slice(0, 8)}…</a>
          </>
        ) : (
          " · covered by the register's hourly root on devnet"
        )}
      </p>
      <p className="tiny soft" style={{ marginTop: 6, marginBottom: 0 }}>
        {STANDING_DISCLAIMER}
      </p>
    </article>
  );
}
