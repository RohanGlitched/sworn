// A compact live strip on the home page's first screen: Sworn's data-quality feed for Coingecko.
// Only rows the worker has marked clean are shown; the feed itself is the JSON route.
import Link from "next/link";
import { I } from "@/components/ui/Icons";

export interface CgRow {
  slug: string;
  issuer: string;
  ticker: string;
  rule: string;
  headline: string;
  clean?: boolean;
}

export function CgStrip({ rows, total, at, seal }: { rows: CgRow[]; total: number; at: string | null; seal: string | null }) {
  const clean = rows.filter((r) => r.clean === true);
  return (
    <div className="cgstrip rise" style={{ "--d": "310ms" } as React.CSSProperties} aria-label="Coingecko data-quality feed">
      <span className="cgs-tag">
        <i className="pulse" aria-hidden="true" />
        Coingecko feed
      </span>
      <div className="cgs-body">
        {clean.length ? (
          <ul>
            {clean.slice(0, 2).map((r) => (
              <li key={r.slug + r.rule}>
                <b>{r.issuer}</b> <span className="tkr">{r.ticker}</span> <span className="h">{r.headline}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>Supply gaps between Coingecko and the chain, listed once verified.</p>
        )}
      </div>
      <Link className="cgs-more" href="/accuracy#feed" title={at ? `Updated ${at.slice(0, 16).replace("T", " ")} UTC` : undefined}>
        {clean.length || total ? `${clean.length} of ${total} rows verified` : "Open the feed"}
        <I name="arrow" />
      </Link>
    </div>
  );
}
