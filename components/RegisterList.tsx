"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Verdict } from "@/lib/core/types";
import { fmtDate, fmtDateTimeUtc } from "@/lib/core/numbers";
import { VERDICT_LONG } from "@/lib/view/ui";
import { Strip, Legend } from "./Strip";

export interface RegRow {
  slug: string;
  no: number;
  issuer: string;
  ticker: string;
  filedDate: string;
  framework: string;
  ttfVersion: string;
  authoredBy?: string;
  strip: Verdict[];
  counts: Record<Verdict, number> | null;
  ruledAt: string | null;
  hasWallets: boolean;
  openNotices: number;
  struck: number;
}

export function RegisterList({ rows }: { rows: RegRow[] }) {
  const [q, setQ] = useState("");
  const [verdict, setVerdict] = useState<"" | Verdict>("");
  const [wallets, setWallets] = useState(false);
  const [sort, setSort] = useState<"no" | "filed" | "issues">("no");
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    let l = rows.filter((r) => (!t || r.issuer.toLowerCase().includes(t) || r.ticker.toLowerCase().includes(t)) && (!verdict || (r.counts?.[verdict] ?? 0) > 0) && (!wallets || r.hasWallets));
    if (sort === "filed") l = [...l].sort((a, b) => (a.filedDate < b.filedDate ? 1 : -1));
    if (sort === "issues") l = [...l].sort((a, b) => b.openNotices - a.openNotices || a.no - b.no);
    return l;
  }, [rows, q, verdict, wallets, sort]);
  const clear = () => {
    setQ("");
    setVerdict("");
    setWallets(false);
  };
  return (
    <>
      <div className="filters" role="search">
        <label className="sr-only" htmlFor="rq">
          Search issuer or ticker
        </label>
        <input id="rq" type="search" placeholder="Search issuer or ticker" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="sr-only" htmlFor="rv">
          Verdict
        </label>
        <select id="rv" value={verdict} onChange={(e) => setVerdict(e.target.value as "" | Verdict)}>
          <option value="">Any verdict</option>
          {(["holds", "differs", "doesnt_add_up", "changed", "cant_check"] as Verdict[]).map((v) => (
            <option key={v} value={v}>
              Has a {VERDICT_LONG[v]} ruling
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="rs">
          Sort
        </label>
        <select id="rs" value={sort} onChange={(e) => setSort(e.target.value as "no" | "filed" | "issues")}>
          <option value="no">Sort by filing number</option>
          <option value="filed">Newest filing first</option>
          <option value="issues">Most notices first</option>
        </select>
        <label className="pill check">
          <input type="checkbox" checked={wallets} onChange={(e) => setWallets(e.target.checked)} /> Declares wallets
        </label>
      </div>
      <div className="paper paper-pad">
        <div className="docket-row docket-head">
          <span>Filing</span>
          <span>Issuer</span>
          <span className="filed">Filed</span>
          <span>Claims, one mark each</span>
          <span>Notices</span>
        </div>
        {list.length === 0 ? (
          <p style={{ padding: "24px 0" }}>
            No filing matches.{" "}
            <button type="button" className="btn small" onClick={clear}>
              Clear the filter
            </button>
          </p>
        ) : (
          <ul className="docket">
            {list.map((r) => (
              <li key={r.slug}>
                <Link className="docket-row" href={`/filings/${r.slug}`}>
                  <span className="no num">No. {String(r.no).padStart(4, "0")}</span>
                  <span>
                    <span className="issuer">{r.issuer}</span> <span className="small soft">{r.ticker}</span>
                    <div className="sub">
                      TTF {r.framework} v{r.ttfVersion}
                      {r.authoredBy === "Blockworks" ? ", prepared by Blockworks" : ""}
                    </div>
                  </span>
                  <span className="filed small num">{fmtDate(r.filedDate)}</span>
                  <span className="strip-cell">
                    <Strip marks={r.strip} />
                    <div className="sub" style={{ marginTop: 4 }}>
                      {r.counts ? `${r.strip.length} claims, ${r.counts.holds} hold` : "Not ruled yet"}
                      {r.ruledAt ? `, checked ${fmtDateTimeUtc(r.ruledAt)}` : ""}
                    </div>
                  </span>
                  <span className="small">{r.openNotices ? `${r.openNotices} notice${r.openNotices > 1 ? "s" : ""}` : <span className="soft">None</span>}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div style={{ marginTop: 16 }}>
          <Legend />
        </div>
      </div>
    </>
  );
}
