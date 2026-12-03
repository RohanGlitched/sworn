"use client";
// The register as a list view: a status filter, verdict chips, search, rows grouped by what they ask of
// the issuer, and a detail panel for the selected filing. j/k move, Enter opens, / searches.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Verdict } from "@/lib/core/types";
import { fmtDate, fmtDateTimeUtc, fmtInt, fmtUsd } from "@/lib/core/numbers";
import { I } from "@/components/ui/Icons";
import { Dot, ORDER, Pie, Strip, Tile, V } from "@/components/ui/verdict";
import { GROUPS, type Group, type RegItem } from "./types";

type Status = "all" | Group;
type Sort = "attention" | "filed" | "no" | "name" | "notices";

const SORTS: { k: Sort; label: string }[] = [
  { k: "attention", label: "Most to explain" },
  { k: "notices", label: "Most open notices" },
  { k: "filed", label: "Newest filing" },
  { k: "no", label: "Filing number" },
  { k: "name", label: "Issuer, A to Z" },
];
const CHIPS: Verdict[] = ["differs", "breached", "doesnt_add_up", "under_review", "changed", "holds", "cant_check"];
const weight = (r: RegItem) => r.explain * 100 + r.review * 10 + r.changed;

function short(r: RegItem): { v: Verdict; t: string } | null {
  if (r.explain) {
    const c = r.counts!;
    const v: Verdict = c.differs ? "differs" : c.breached ? "breached" : "doesnt_add_up";
    return { v, t: `${r.explain} to explain` };
  }
  if (r.review) return { v: "under_review", t: `${r.review} held for hand-check` };
  if (r.changed) return { v: "changed", t: `${r.changed} changed` };
  return null;
}

export function RegisterApp({ items, runAt, runAgo }: { items: RegItem[]; runAt: string; runAgo: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [on, setOn] = useState<Verdict[]>([]);
  const [wallets, setWallets] = useState(false);
  const [sort, setSort] = useState<Sort>("attention");
  const [shut, setShut] = useState<Group[]>(["review"]);
  const [sel, setSel] = useState<string | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const matches = useCallback(
    (r: RegItem, ignoreStatus = false) => {
      const t = q.trim().toLowerCase();
      if (t && !(r.issuer.toLowerCase().includes(t) || r.ticker.toLowerCase().includes(t) || r.slug.includes(t))) return false;
      if (!ignoreStatus && status !== "all" && r.group !== status) return false;
      if (on.length && !on.every((v) => (r.counts?.[v] ?? 0) > 0)) return false;
      if (wallets && !r.hasWallets) return false;
      return true;
    },
    [q, status, on, wallets],
  );

  const list = useMemo(() => {
    const l = items.filter((r) => matches(r));
    const by: Record<Sort, (a: RegItem, b: RegItem) => number> = {
      attention: (a, b) => weight(b) - weight(a) || b.claims - a.claims || a.issuer.localeCompare(b.issuer),
      notices: (a, b) => b.openNotices - a.openNotices || weight(b) - weight(a),
      filed: (a, b) => (a.filedDate < b.filedDate ? 1 : a.filedDate > b.filedDate ? -1 : 0),
      no: (a, b) => a.no - b.no,
      name: (a, b) => a.issuer.localeCompare(b.issuer),
    };
    return l.sort(by[sort]);
  }, [items, matches, sort]);

  const groups = useMemo(() => GROUPS.map((g) => ({ ...g, rows: list.filter((r) => r.group === g.k) })).filter((g) => g.rows.length), [list]);
  const visible = useMemo(() => groups.flatMap((g) => (shut.includes(g.k) ? [] : g.rows)), [groups, shut]);
  const statusN = useMemo(() => {
    const base = items.filter((r) => matches(r, true));
    const m: Record<string, number> = { all: base.length };
    for (const g of GROUPS) m[g.k] = base.filter((r) => r.group === g.k).length;
    return m;
  }, [items, matches]);

  const current = items.find((r) => r.slug === sel) ?? visible[0] ?? null;
  const filtered = !!(q || status !== "all" || on.length || wallets);
  const clear = () => {
    setQ("");
    setStatus("all");
    setOn([]);
    setWallets(false);
  };

  const focusRow = useCallback((slug: string) => {
    const el = listRef.current?.querySelector<HTMLAnchorElement>(`[data-slug="${slug}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "nearest" });
    }
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if (document.querySelector(".pal")) return;
      if (e.key === "/" && !typing) {
        e.preventDefault();
        search.current?.focus();
        return;
      }
      if (e.key === "Escape") {
        if (peek) setPeek(null);
        else if (typing && t === search.current) {
          if (q) setQ("");
          else search.current?.blur();
        }
        return;
      }
      if (typing && !(t === search.current && (e.key === "ArrowDown" || e.key === "Enter"))) return;
      const inList = !!t && !!listRef.current?.contains(t);
      const down = e.key === "j" || (e.key === "ArrowDown" && (inList || t === search.current));
      const up = e.key === "k" || (e.key === "ArrowUp" && inList);
      if (!down && !up && e.key !== "Enter") return;
      if (!visible.length) return;
      const i = current ? visible.findIndex((r) => r.slug === current.slug) : -1;
      if (e.key === "Enter") {
        if (t === search.current && visible[0]) {
          e.preventDefault();
          router.push(`/filings/${(current && i >= 0 ? current : visible[0]).slug}`);
        }
        return; // a focused row is a link: Enter opens it
      }
      e.preventDefault();
      const next = visible[Math.max(0, Math.min(visible.length - 1, i < 0 ? 0 : i + (down ? 1 : -1)))];
      setSel(next.slug);
      focusRow(next.slug);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, current, peek, q, router, focusRow]);

  useEffect(() => {
    if (!peek) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [peek]);

  const peekItem = items.find((r) => r.slug === peek) ?? null;

  return (
    <div className="rg-app">
      <div className="rg-main">
        <div className="rg-bar">
          <div className="seg rg-status" role="group" aria-label="Show filings by status">
            <button type="button" aria-pressed={status === "all"} onClick={() => setStatus("all")}>
              All <em>{statusN.all}</em>
            </button>
            {GROUPS.filter((g) => statusN[g.k] > 0 || status === g.k).map((g) => (
              <button key={g.k} type="button" aria-pressed={status === g.k} onClick={() => setStatus(status === g.k ? "all" : g.k)}>
                {g.k === "explain" ? "To explain" : g.k === "changed" ? "Changed" : g.k === "review" ? "Held" : g.label} <em>{statusN[g.k]}</em>
              </button>
            ))}
          </div>
          <div className="rg-tools">
            <label className="rg-search">
              <I name="search" />
              <span className="sr">Search by issuer or ticker</span>
              <input ref={search} type="search" placeholder="Search issuer or ticker" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" spellCheck={false} />
              <kbd aria-hidden="true">/</kbd>
            </label>
            <label className="rg-sort">
              <I name="display" />
              <span className="sr">Sort by</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                {SORTS.map((s) => (
                  <option key={s.k} value={s.k}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <div className="rg-chips" role="group" aria-label="Only filings with a ruling of this kind">
          <span className="rg-chips-h">
            <I name="filter" />
            Has a ruling
          </span>
          {CHIPS.map((v) => {
            const n = items.filter((r) => (r.counts?.[v] ?? 0) > 0).length;
            const pressed = on.includes(v);
            if (!n && !pressed) return null;
            return (
              <button key={v} type="button" className="rg-chip" aria-pressed={pressed} disabled={!n && !pressed} onClick={() => setOn((x) => (pressed ? x.filter((y) => y !== v) : [...x, v]))} aria-label={`${V[v].n}: ${n} filing${n === 1 ? "" : "s"}`}>
                <Dot v={v} />
                {V[v].n}
                <em>{n}</em>
              </button>
            );
          })}
          <button type="button" className="rg-chip" aria-pressed={wallets} onClick={() => setWallets((w) => !w)}>
            <I name="eye" />
            Declared wallets
          </button>
          {filtered ? (
            <button type="button" className="rg-chip clear" onClick={clear}>
              <I name="x" />
              Clear
            </button>
          ) : null}
        </div>

        <p className="sr" role="status" aria-live="polite">
          {filtered ? `${list.length} of ${items.length} filings match.` : `${items.length} filings.`}
        </p>

        <div className="rg-list" ref={listRef}>
          {groups.length === 0 ? (
            <div className="empty">
              <b>No filing matches those filters</b>
              <button type="button" className="btn btn-ghost btn-sm" onClick={clear} style={{ marginTop: 12 }}>
                Clear the filters
              </button>
            </div>
          ) : (
            groups.map((g) => {
              const closed = shut.includes(g.k);
              return (
                <section key={g.k} className="rg-grp" aria-label={`${g.label}, ${g.rows.length}`}>
                  <button type="button" className="rg-grp-h" aria-expanded={!closed} onClick={() => setShut((s) => (closed ? s.filter((x) => x !== g.k) : [...s, g.k]))} title={g.note}>
                    <I name="chev" className="cv" />
                    <GroupMark g={g.k} />
                    <span className="t">{g.label}</span>
                    <span className="n">{g.rows.length}</span>
                    <span className="note">{g.note}</span>
                  </button>
                  {closed ? null : (
                    <ul>
                      {g.rows.map((r) => {
                        const s = short(r);
                        const isSel = current?.slug === r.slug;
                        return (
                          <li key={r.slug} className={`rg-li${isSel ? " sel" : ""}`}>
                            <Link href={`/filings/${r.slug}`} className="rg-row" data-slug={r.slug} onFocus={() => setSel(r.slug)} onMouseEnter={() => setSel(r.slug)} aria-describedby={`t-${r.slug}`}>
                              <span className="no num">{String(r.no).padStart(3, "0")}</span>
                              <Pie counts={r.counts} />
                              <span className="who">
                                <span className="nm">{r.issuer}</span>
                                <span className="tkr">{r.ticker}</span>
                                {r.blockworks ? <span className="tag">Prepared by Blockworks</span> : null}
                              </span>
                              <span className="sr" id={`t-${r.slug}`}>
                                {r.claims} claims: {r.tally}.
                              </span>
                              <span className="flag">
                                {s ? (
                                  <span className="pill">
                                    <Dot v={s.v} />
                                    {s.t}
                                  </span>
                                ) : null}
                              </span>
                              <span className="bar-c" aria-hidden="true">
                                <Strip marks={r.strip} max={14} />
                              </span>
                              <span className="ntc" aria-hidden="true">
                                {r.openNotices ? (
                                  <>
                                    <I name="bell" />
                                    {r.openNotices}
                                  </>
                                ) : null}
                              </span>
                              <span className="when num" title="Filing date">
                                <span className="sr">Filed </span>
                                {fmtDate(r.filedDate)}
                              </span>
                            </Link>
                            <button type="button" className="rg-peek" onClick={() => setPeek(r.slug)} aria-label={`Peek at ${r.issuer}`}>
                              <I name="eye" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              );
            })
          )}
        </div>
        <div className="rg-foot">
          <span>
            {filtered ? `${list.length} of ${items.length} filings` : `${items.length} filings`}, last full run {runAgo}
          </span>
          <span className="keys" aria-hidden="true">
            <kbd>j</kbd>
            <kbd>k</kbd> move <kbd>Enter</kbd> open <kbd>/</kbd> search
          </span>
        </div>
      </div>

      <aside className="rg-side" aria-label="Selected filing">
        {current ? <Detail r={current} runAt={runAt} /> : <div className="empty">Pick a filing to see its rulings.</div>}
      </aside>

      {peekItem ? (
        <div className="rg-drawer" role="dialog" aria-modal="true" aria-label={`${peekItem.issuer} at a glance`}>
          <button type="button" className="rg-scrim" aria-label="Close" onClick={() => setPeek(null)} />
          <div className="rg-sheet">
            <div className="rg-grab" aria-hidden="true" />
            <button type="button" className="icon-btn rg-close" onClick={() => setPeek(null)} aria-label="Close" autoFocus>
              <I name="x" />
            </button>
            <Detail r={peekItem} runAt={runAt} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function GroupMark({ g }: { g: Group }) {
  const c = g === "explain" ? V.differs.c : g === "review" ? V.under_review.c : g === "changed" ? V.changed.c : g === "clean" ? V.holds.c : V.cant_check.c;
  return <i className="d" style={{ "--c": c } as CSSProperties} aria-hidden="true" />;
}

function Detail({ r, runAt }: { r: RegItem; runAt: string }) {
  const total = r.claims || 1;
  const rows = ORDER.filter((v) => (r.counts?.[v] ?? 0) > 0);
  return (
    <div className="rg-dt">
      <div className="rg-dt-h">
        <Tile ticker={r.ticker} size="lg" />
        <div>
          <h2>
            {r.issuer} <span>{r.ticker}</span>
          </h2>
          <p>
            No. {String(r.no).padStart(4, "0")}, TTF {r.framework} v{r.ttfVersion}
          </p>
        </div>
      </div>

      <div className="rg-dt-sum">
        <Pie counts={r.counts} />
        <p>{r.counts ? `${r.claims} claims ruled: ${r.tally}.` : "Not ruled yet."}</p>
      </div>

      {rows.length ? (
        <ul className="rg-dt-bars" aria-label="Rulings by verdict">
          {rows.map((v) => {
            const n = r.counts![v];
            return (
              <li key={v}>
                <span className="l">
                  <Dot v={v} />
                  {V[v].n}
                </span>
                <span className="t" aria-hidden="true">
                  <i style={{ width: `${Math.max(4, (n / total) * 100)}%`, "--c": V[v].c } as CSSProperties} />
                </span>
                <span className="n num">{n}</span>
              </li>
            );
          })}
        </ul>
      ) : null}

      {r.top.length ? (
        <div className="rg-dt-claims">
          <h3>Rulings that need a look first</h3>
          <ul>
            {r.top.map((c) => (
              <li key={c.id}>
                <Link href={`/filings/${r.slug}#${c.id}`}>
                  <Dot v={c.verdict} />
                  <span className="hl">{c.headline}</span>
                  <span className="rl">{c.rule}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <dl className="kv rg-dt-kv">
        <dt>Filed</dt>
        <dd>{fmtDate(r.filedDate)}</dd>
        <dt>Written by</dt>
        <dd>{r.blockworks ? "Blockworks, from public sources" : r.issuer}</dd>
        <dt>Checked</dt>
        <dd>{r.ruledAt ? fmtDateTimeUtc(r.ruledAt) : `Not yet; last run ${fmtDateTimeUtc(runAt)}`}</dd>
        <dt>Notices</dt>
        <dd>{r.openNotices ? `${r.openNotices} published` : r.reviewNotices ? "Held for hand-check" : "None"}</dd>
        <dt>Wallets</dt>
        <dd>{r.hasWallets ? "Declared, watched between runs" : "None declared"}</dd>
        <dt>Struck</dt>
        <dd>{r.struck ? `${r.struck} by the guard, never ruled` : "Nothing"}</dd>
        {r.priceUsd ? (
          <>
            <dt>Price</dt>
            <dd>{fmtUsd(r.priceUsd)} on Coingecko</dd>
          </>
        ) : null}
        {r.undeclaredHolders ? (
          <>
            <dt>Holders</dt>
            <dd>{fmtInt(r.undeclaredHolders)} large, not named by the filing</dd>
          </>
        ) : null}
      </dl>

      <div className="rg-dt-act">
        <Link className="btn btn-primary btn-sm" href={`/filings/${r.slug}`}>
          Open the filing
          <I name="arrow" />
        </Link>
        <a className="btn btn-ghost btn-sm" href={r.sourceUrl} rel="noopener">
          On Blockworks
          <I name="ext" />
        </a>
      </div>
    </div>
  );
}
