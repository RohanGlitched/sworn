"use client";
// The agent's last recorded run on one filing, ruling by ruling with every call it made.
// "Replay" plays the calls back at their recorded pace (shortened); a filing can be picked with ?f=slug.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { BenchCall, BenchFiling } from "@/components/bench/types";
import { Pill, Tile } from "@/components/ui/verdict";
import { I } from "@/components/ui/Icons";

const SRC: Record<BenchCall["source"], string> = { coingecko: "Coingecko", "solana-rpc": "Solana RPC", arithmetic: "Arithmetic", filing: "Filing", "issuer-docs": "Issuer docs" };
const ms = (n: number | null) => (n === null ? "" : n < 1000 ? `${n} ms` : `${(n / 1000).toFixed(1)} s`);

const SEV: Record<string, number> = { breached: 0, changed: 1, differs: 2, doesnt_add_up: 3, holds: 4, cant_check: 5 };
const isHeld = (x: { verdict: string }) => x.verdict === "under_review";
/** The ruling the pane opens on: the most severe public one, never a held one. -1 when none is public. */
function firstPublic(rs: BenchFiling["rulings"]): number {
  let best = -1;
  rs.forEach((x, i) => {
    if (isHeld(x)) return;
    if (best < 0 || (SEV[x.verdict] ?? 9) < (SEV[rs[best].verdict] ?? 9)) best = i;
  });
  return best;
}

export function RunReplay({ initial, options }: { initial: BenchFiling; options: { slug: string; issuer: string }[] }) {
  const [f, setF] = useState<BenchFiling>(initial);
  const [sel, setSel] = useState(() => firstPublic(initial.rulings));
  const [play, setPlay] = useState<{ r: number; c: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (slug: string, push: boolean) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/bench/${encodeURIComponent(slug)}`);
      if (r.ok) {
        const j: BenchFiling = await r.json();
        setF(j);
        setSel(firstPublic(j.rulings));
        setPlay(null);
        if (push) {
          const u = new URL(window.location.href);
          u.searchParams.set("f", slug);
          window.history.replaceState(null, "", u.toString());
        }
      }
    } catch {}
    setBusy(false);
  }, []);

  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get("f");
    if (want && want !== initial.slug && /^[a-z0-9-]{1,40}$/.test(want)) load(want, false);
  }, [initial.slug, load]);

  // step the replay: one call at a time, paced by its recorded time (40 to 700 ms on screen)
  useEffect(() => {
    if (!play) return;
    const ru = f.rulings[play.r];
    if (!ru) {
      setPlay(null);
      return;
    }
    if (isHeld(ru)) {
      timer.current = setTimeout(() => setPlay((p) => (p ? (p.r + 1 < f.rulings.length ? { r: p.r + 1, c: 0 } : null) : p)), 60);
      return () => {
        if (timer.current) clearTimeout(timer.current);
      };
    }
    if (sel !== play.r) setSel(play.r);
    const call = ru.calls[play.c];
    const wait = call ? Math.min(700, Math.max(40, (call.ms ?? 60) / 3)) : 260;
    timer.current = setTimeout(() => {
      setPlay((p) => {
        if (!p) return p;
        const cur = f.rulings[p.r];
        if (p.c < cur.calls.length) return { r: p.r, c: p.c + 1 };
        return p.r + 1 < f.rulings.length ? { r: p.r + 1, c: 0 } : null;
      });
    }, wait);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [play, f, sel]);

  const start = () => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (play) return setPlay(null);
    if (still) return;
    setPlay({ r: 0, c: 0 });
  };

  const r = f.rulings[sel] && !isHeld(f.rulings[sel]) ? f.rulings[sel] : undefined;
  const heldCount = f.rulings.filter(isHeld).length;
  const total = f.rulings.reduce((s, x) => s + (isHeld(x) ? 0 : x.calls.length), 0);
  const shownCalls = r ? (play && play.r === sel ? r.calls.slice(0, play.c) : r.calls) : [];
  const maxMs = Math.max(1, ...(r?.calls.map((c) => c.ms ?? 0) ?? [1]));

  return (
    <div className="panel ag-replay" aria-busy={busy}>
      <div className="panel-bar">
        <Tile ticker={f.ticker} />
        <strong>{f.issuer}</strong>
        <span className="muted mono ag-run-id">{f.runId}</span>
        <span className="r">{f.ruledAt ? `${f.ruledAt.slice(0, 10)}, ${f.ruledAt.slice(11, 16)} UTC` : ""}</span>
      </div>
      <div className="ag-replay-tools">
        <label className="ag-pick">
          <span className="sr">Filing</span>
          <select value={f.slug} onChange={(e) => load(e.target.value, true)} disabled={busy}>
            {options.map((o) => (
              <option key={o.slug} value={o.slug}>
                {o.issuer}
              </option>
            ))}
          </select>
          <I name="caret" />
        </label>
        <span className="ag-meta">
          {f.rulings.length - heldCount} rulings{heldCount ? ` and ${heldCount} held for hand-check` : ""}, {total} calls, claims read once by {f.model}
          {f.struck ? `, ${f.struck} struck by the guard` : ""}
        </span>
        <button type="button" className="btn btn-sm btn-ghost ag-play" onClick={start} aria-pressed={!!play}>
          <I name={play ? "x" : "play"} />
          {play ? "Stop" : "Replay the run"}
        </button>
      </div>
      <div className="ag-replay-body">
        <ol className="ag-rulings" aria-label="Rulings in claim order">
          {f.rulings.map((x, i) => {
            const done = !play || i < play.r || (i === play.r && play.c >= x.calls.length);
            const now = play?.r === i;
            if (isHeld(x))
              return (
                <li key={x.claimId} className="ag-held">
                  <span className="ag-ru wait" aria-disabled="true">
                    <span className="sect">&middot;</span>
                    <span className="h">
                      <b>Under review</b>
                    </span>
                    <Pill v="under_review" />
                  </span>
                </li>
              );
            return (
              <li key={x.claimId}>
                <button type="button" className={`ag-ru${i === sel ? " on" : ""}${now ? " now" : ""}${done ? "" : " wait"}`} onClick={() => (setPlay(null), setSel(i))} aria-current={i === sel ? "true" : undefined}>
                  <span className="sect">{x.sect || x.claimId.replace(/^.*-/, "")}</span>
                  <span className="h">
                    <b>{x.headline}</b>
                    <small>{x.quote}</small>
                  </span>
                  <Pill v={x.verdict} />
                </button>
              </li>
            );
          })}
        </ol>
        {r ? (
          <div className="ag-calls-pane">
            {r.quote ? <p className="ag-q">&ldquo;{r.quote}&rdquo;</p> : null}
            <p className="ag-rule">
              <span className="c-rule">{r.rule}</span> {r.ruleTitle}
              {r.rulingHash ? (
                <span className="ag-hash mono" title={r.rulingHash}>
                  {r.rulingHash.slice(0, 10)}…{r.inSeal ? ", in the seal" : ""}
                </span>
              ) : null}
            </p>
            {r.calls.length ? (
              <ol className="ag-cl" aria-label="Calls behind this ruling">
                {shownCalls.map((c, j) => (
                  <li key={j}>
                    <span className={`src s-${c.source}`}>{SRC[c.source]}</span>
                    <span className="nm">{c.name}</span>
                    <span className="bar" aria-hidden="true">
                      <i style={{ width: `${c.ms ? Math.max(3, (c.ms / maxMs) * 100) : 0}%` }} />
                    </span>
                    <span className="t">{c.cached ? "cache" : ms(c.ms)}</span>
                  </li>
                ))}
                {play && play.r === sel && play.c < r.calls.length ? <li className="ag-cl-wait">Calling…</li> : null}
              </ol>
            ) : (
              <p className="ag-none">No call needed: the filing&apos;s own text decides this one.</p>
            )}
            <Link className="tlink" href={`/filings/${f.slug}#${r.claimId}`}>
              Open this ruling with its exhibits <I name="arrow" />
            </Link>
          </div>
        ) : (
          <div className="empty">
            <b>{f.rulings.length ? "Nothing public to replay" : "No rulings"}</b>
            {f.rulings.length ? "Every ruling on this filing is held for hand-check." : "This filing has not been ruled yet."}
          </div>
        )}
      </div>
    </div>
  );
}
