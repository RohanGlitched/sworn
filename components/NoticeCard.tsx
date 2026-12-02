"use client";
import Link from "next/link";
import { useState } from "react";
import type { Notice } from "@/lib/core/types";
import { fmtDateTimeUtc } from "@/lib/core/numbers";
import { Stamp } from "./Stamp";

const KIND_LINE: Record<Notice["kind"], string> = {
  differs: "The filing differs from the chain. Explanation requested.",
  breached: "A commitment in the filing was breached. Explanation requested.",
  doesnt_add_up: "The filing's own numbers don't add up. Explanation requested.",
  changed: "The chain changed after the filing. Recorded for the register.",
};

export function NoticeCard({ n, full }: { n: Notice; full?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <article className="paper paper-pad notice" id={n.id}>
      <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <Stamp verdict={n.kind} id={n.claimId} />
        <div>
          <div style={{ fontWeight: 700 }}>
            {full ? `Notice ${n.id}` : <Link href={`/notices/${n.id}`}>Notice {n.id}</Link>}: {n.issuer} ({n.ticker}), §{n.section}
          </div>
          <div className="tiny soft">
            Filed {fmtDateTimeUtc(n.createdAt)} under {n.rule}. {KIND_LINE[n.kind]}
          </div>
        </div>
      </div>
      <div className="grid-2" style={{ marginTop: 16, gap: 20 }}>
        <div>
          <div className="small soft" style={{ fontWeight: 600 }}>
            The filing says
          </div>
          <p className="typed" style={{ fontSize: 14.5, lineHeight: "22px", margin: "4px 0 0" }}>
            {n.said}
          </p>
        </div>
        <div>
          <div className="small soft" style={{ fontWeight: 600 }}>
            The chain and the numbers show
          </div>
          <p className="small" style={{ margin: "4px 0 0" }}>
            {n.shows}
          </p>
        </div>
      </div>
      <div className="note-box" style={{ marginTop: 16 }}>
        {n.review === "checked" ? "Checked by hand before publication." : "Awaiting a hand check. Sworn checks every notice about a real issuer by hand before it is posted anywhere outside this register."}
      </div>
      <div style={{ marginTop: 14 }}>
        <div className="small soft" style={{ fontWeight: 600 }}>
          Text ready for X ({n.xText.length} characters)
        </div>
        <pre className="code">{n.xText}</pre>
        <div className="actions" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="btn small"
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
          <Link className="btn small" href={`/filings/${n.slug}#${n.claimId}`}>
            Open the ruling and exhibits
          </Link>
        </div>
      </div>
      <p className="tiny soft" style={{ marginTop: 12, marginBottom: 0 }}>
        Ruling hash <code className="code">{n.rulingHash}</code>
        {n.seal?.tx ? "" : ". Sealed with the register's hourly root; a per-notice memo comes with the watcher."}
      </p>
    </article>
  );
}
