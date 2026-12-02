"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Verdict } from "@/lib/core/types";
import { fmtDate, fmtDateTimeUtc } from "@/lib/core/numbers";
import { STAMP_WORD, VERDICT_LONG } from "@/lib/view/ui";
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
  classes?: { substantiveHolds: number; identity: number; existence: number } | null;
  undeclaredHolders?: number;
}

// "3 hold, 1 identity check, 1 address only": identity and existence checks are counted apart from real Holds
const holdWords = (r: RegRow) => {
  if (!r.counts) return "";
  const c = r.classes;
  const sub = c ? c.substantiveHolds : r.counts.holds;
  let s = `${sub} hold`;
  if (c?.identity) s += `, ${c.identity} identity check${c.identity === 1 ? "" : "s"}`;
  if (c?.existence) s += `, ${c.existence} address${c.existence === 1 ? "" : "es"} found, role not checked`;
  return s;
};

const FILTERS: Verdict[] = ["differs", "breached", "doesnt_add_up", "changed", "holds", "cant_check"];
type Sort = "findings" | "no" | "filed" | "issues" | "name";
// what asks the issuer for an explanation; Changed since filing asks nothing, so it is counted apart
const findings = (r: RegRow) => (r.counts ? r.counts.differs + r.counts.breached + r.counts.doesnt_add_up : 0);
const changed = (r: RegRow) => r.counts?.changed ?? 0;
const has = (r: RegRow, v: Verdict) => (r.counts?.[v] ?? 0) > 0;

export function RegisterList({ rows }: { rows: RegRow[] }) {
  const [q, setQ] = useState("");
  const [on, setOn] = useState<Verdict[]>([]);
  const [wallets, setWallets] = useState(false);
  const [sort, setSort] = useState<Sort>("findings");
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    let l = rows.filter((r) => (!t || r.issuer.toLowerCase().includes(t) || r.ticker.toLowerCase().includes(t) || r.slug.includes(t)) && on.every((v) => has(r, v)) && (!wallets || r.hasWallets));
    if (sort === "findings") l = [...l].sort((a, b) => findings(b) - findings(a) || changed(b) - changed(a) || b.strip.length - a.strip.length);
    if (sort === "filed") l = [...l].sort((a, b) => (a.filedDate < b.filedDate ? 1 : -1));
    if (sort === "issues") l = [...l].sort((a, b) => b.openNotices - a.openNotices || findings(b) - findings(a));
    if (sort === "name") l = [...l].sort((a, b) => a.issuer.localeCompare(b.issuer));
    if (sort === "no") l = [...l].sort((a, b) => a.no - b.no);
    return l;
  }, [rows, q, on, wallets, sort]);
  const clear = () => {
    setQ("");
    setOn([]);
    setWallets(false);
  };
  const toggle = (v: Verdict) => setOn((x) => (x.includes(v) ? x.filter((y) => y !== v) : [...x, v]));
  const filtered = q || on.length || wallets;

  return (
    <div className="reg">
      <div className="reg-tools" role="search" aria-label="Filter the register">
        <div className="reg-search">
          <label htmlFor="rq" className="sr-only">
            Search by issuer or ticker
          </label>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="M13 13l4.5 4.5" />
          </svg>
          <input id="rq" type="search" placeholder="Search by issuer or ticker" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
        </div>
        <div className="reg-sort">
          <label htmlFor="rs" className="small soft">
            Sort
          </label>
          <select id="rs" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="findings">Most to explain</option>
            <option value="issues">Most open notices</option>
            <option value="filed">Newest filing</option>
            <option value="no">Filing number</option>
            <option value="name">Issuer, A to Z</option>
          </select>
        </div>
      </div>
      <div className="reg-chips" role="group" aria-label="Show filings with a ruling of this kind">
        <span className="small soft">Show filings with</span>
        {FILTERS.map((v) => {
          const n = rows.filter((r) => has(r, v)).length;
          return (
            <button key={v} type="button" className={`stamp-chip v-${v}`} aria-pressed={on.includes(v)} disabled={!n && !on.includes(v)} onClick={() => toggle(v)} aria-label={`${VERDICT_LONG[v]}: ${n} filing${n === 1 ? "" : "s"}`}>
              <span className={`stamp small v-${v}`} style={{ ["--rot" as any]: `${(FILTERS.indexOf(v) % 2 ? 1 : -1) * 1.2}deg` }}>
                {STAMP_WORD[v]}
              </span>
              <span className="sc-n">{n}</span>
            </button>
          );
        })}
        <button type="button" className="chip" aria-pressed={wallets} onClick={() => setWallets((w) => !w)}>
          Declared wallets
        </button>
        {filtered ? (
          <button type="button" className="chip chip-clear" onClick={clear}>
            Clear
          </button>
        ) : null}
      </div>
      <p className="small soft reg-count" role="status" aria-live="polite">
        {filtered ? `${list.length} of ${rows.length} filings match.` : `${rows.length} filings.`}
      </p>

      <div className="paper reg-sheet">
        <div className="rg-row rg-head" aria-hidden="true">
          <span>No.</span>
          <span>Issuer</span>
          <span>Filed</span>
          <span>Claims, one mark each</span>
          <span>Open notices</span>
        </div>
        {list.length === 0 ? (
          <div className="reg-empty">
            <p>No filing matches those filters.</p>
            <button type="button" className="btn btn-sm" onClick={clear}>
              Clear the filters
            </button>
          </div>
        ) : (
          <ul className="rg-list">
            {list.map((r) => {
              const f = findings(r);
              return (
                <li key={r.slug}>
                  <Link href={`/filings/${r.slug}`} className={`rg-row${f ? " has-find" : ""}`}>
                    <span className="rg-no tiny">{String(r.no).padStart(4, "0")}</span>
                    <span className="rg-who">
                      <span className="rg-name">
                        {r.issuer} <span className="faint">{r.ticker}</span>
                      </span>
                      <span className="tiny soft">
                        TTF {r.framework} v{r.ttfVersion}
                        {r.authoredBy === "Blockworks" ? ", prepared by Blockworks" : ", written by the issuer"}
                      </span>
                    </span>
                    <span className="rg-filed small">{fmtDate(r.filedDate)}</span>
                    <span className="rg-strip">
                      <Strip marks={r.strip} />
                      <span className="tiny soft">
                        {r.counts ? `${r.strip.length} claims: ${f ? `${f} to explain, ` : ""}${changed(r) ? `${changed(r)} changed since filing, ` : ""}${holdWords(r)}` : "Not ruled yet"}
                        {r.ruledAt ? `. Checked ${fmtDateTimeUtc(r.ruledAt)}` : ""}
                      </span>
                    </span>
                    <span className="rg-notices small">{r.openNotices ? `${r.openNotices} open` : <span className="faint">No notices</span>}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <div className="reg-legend">
          <Legend />
        </div>
      </div>
    </div>
  );
}
