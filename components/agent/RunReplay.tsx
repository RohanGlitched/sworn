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

export function RunReplay({ initial, options }: { initial: BenchFiling; options: { slug: string; issuer: string }[] }) {
  const [f, setF] = useState<BenchFiling>(initial);
  const [sel, setSel] = useState(0);
  const [play, setPlay] = useState<{ r: number; c: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (slug: string, push: boolean) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/bench/${encodeURIComponent(slug)}`);
      if (r.ok) {
        setF(await r.json());
        setSel(0);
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

  const r = f.rulings[sel];
  const total = f.rulings.reduce((s, x) => s + x.calls.length, 0);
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
          {f.rulings.length} rulings, {total} calls, {f.model}
          {f.inputTokens ? `, ${f.inputTokens.toLocaleString("en-US")} tokens in` : ""}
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
            <p className="ag-q">&ldquo;{r.quote}&rdquo;</p>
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
            <b>No rulings</b>This filing has not been ruled yet.
          </div>
        )}
      </div>
    </div>
  );
}
