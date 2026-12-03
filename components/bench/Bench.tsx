"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Verdict } from "@/lib/core/types";
import { fmtDate, fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import { short } from "@/lib/view/ui";
import type { BenchCall, BenchFiling } from "./types";

// The bench: a filing goes in on the left, each claim is routed to the verifier module
// that can test it, every call lands on the bus at its recorded latency, and rulings
// print on the right. It replays the worker's recorded run; it calls nothing itself.

const FAMILIES = [
  { k: "T", name: "Token", range: "T-001 to 003" },
  { k: "S", name: "Supply", range: "S-101 to 105" },
  { k: "W", name: "Wallets", range: "W-201 to 205" },
  { k: "A", name: "Arithmetic", range: "A-301 to 303" },
  { k: "V", name: "Vesting", range: "V-401" },
  { k: "M", name: "Market makers", range: "M-501" },
  { k: "B", name: "Buybacks", range: "B-601" },
  { k: "G", name: "Governance", range: "G-701" },
] as const;
const famOf = (rule: string) => (rule[0] === "H" ? "W" : rule[0]);

const WORD: Record<Verdict, string> = { holds: "Holds", differs: "Differs", breached: "Breached", changed: "Changed", doesnt_add_up: "Doesn't add up", cant_check: "Can't check", under_review: "Under review" };
const TALLY: { v: Verdict; label: string }[] = [
  { v: "holds", label: "hold" },
  { v: "differs", label: "differ" },
  { v: "changed", label: "changed" },
  { v: "doesnt_add_up", label: "don't add up" },
  { v: "cant_check", label: "can't check" },
];
const isFinding = (v: Verdict) => v === "differs" || v === "breached" || v === "doesnt_add_up" || v === "changed";
const SPEEDS = [1, 4, 10];

type Seg = { kind: "open"; i: number } | { kind: "hold"; real: number } | { kind: "call"; i: number; c: number; axis: number } | { kind: "rule"; i: number };
interface Pulse {
  lane: number;
  t0: number;
  t1: number;
  ms: number | null;
  cached: boolean;
  zero: boolean;
}
interface ClaimSpan {
  i: number;
  t0: number;
  t1: number | null;
  v: Verdict | null;
}
interface LogLine {
  id: number;
  tag: string;
  text: string;
  meta?: string;
  v?: Verdict;
}

const local = (c: BenchCall) => c.source !== "coingecko" && c.source !== "solana-rpc";
const laneOf = (c: BenchCall) => (c.source === "solana-rpc" ? 1 : c.source === "coingecko" ? 2 : 3);
const axisOf = (c: BenchCall) => (local(c) || c.ms === null ? 0 : c.cached ? 6 : Math.max(8, c.ms));

function plan(f: BenchFiling): Seg[] {
  const s: Seg[] = [];
  f.rulings.forEach((r, i) => {
    s.push({ kind: "open", i }, { kind: "hold", real: 380 });
    r.calls.forEach((c, j) => {
      s.push({ kind: "call", i, c: j, axis: axisOf(c) }, { kind: "hold", real: 70 });
    });
    if (!r.calls.length) s.push({ kind: "hold", real: 300 });
    s.push({ kind: "rule", i }, { kind: "hold", real: isFinding(r.verdict) ? 1500 : 420 });
  });
  return s;
}

const callMeta = (c: BenchCall) =>
  local(c) ? "worked out locally, no call" : c.ms === null ? "time not recorded" : c.cached ? `served from cache, first read ${fmtInt(c.ms)} ms` : `${fmtInt(c.ms)} ms${c.slot ? `, slot ${fmtInt(c.slot)}` : ""}${c.status && c.status !== 200 ? `, HTTP ${c.status}` : ""}`;

export function Bench({ initial, autoplay = true, compact = false }: { initial: BenchFiling; autoplay?: boolean; compact?: boolean }) {
  const [f, setF] = useState(initial);
  const [speed, setSpeed] = useState(4);
  const [status, setStatus] = useState<"idle" | "running" | "paused" | "done" | "loading">("idle");
  const [cur, setCur] = useState(-1);
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [ruled, setRuled] = useState<number[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [busyCall, setBusyCall] = useState<string>("");
  const [stampV, setStampV] = useState<Verdict | null>(null);
  const [axisNow, setAxisNow] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tapeList = useRef<HTMLOListElement>(null);
  const sim = useRef({ segs: [] as Seg[], k: 0, pos: 0, axis: 0, pulses: [] as Pulse[], spans: [] as ClaimSpan[], running: false, paused: false, speed: 4, fit: null as null | { from: [number, number]; t: number }, span: 7000, offset: 0, logId: 0, started: false, dirty: true });
  const fRef = useRef(f);
  fRef.current = f;
  sim.current.speed = speed;

  // ---------- events ----------
  const pushLog = useCallback((l: Omit<LogLine, "id">) => {
    const id = ++sim.current.logId;
    setLogs((x) => [...x.slice(-5), { ...l, id }]);
    return id;
  }, []);

  const apply = useCallback(
    (seg: Seg, phase: "start" | "end", batch = false) => {
      const S = sim.current;
      const fl = fRef.current;
      if (seg.kind === "open") {
        const r = fl.rulings[seg.i];
        S.spans.push({ i: seg.i, t0: S.axis, t1: null, v: null });
        if (batch) return;
        setCur(seg.i);
        setBusy(famOf(r.rule));
        setBusyCall("");
        setStampV(null);
        setLogs([]);
        pushLog({ tag: "claim", text: `${r.sect || "The claim"} goes to the ${r.ruleTitle.toLowerCase()} check (${r.rule}).` });
        if (!r.calls.length) pushLog({ tag: "none", text: "Nothing public can test this claim, so no call is made." });
        const li = tapeList.current?.querySelector<HTMLElement>(`[data-i="${seg.i}"]`);
        const box = tapeList.current;
        if (li && box) box.scrollTo({ top: Math.max(0, li.offsetTop - box.clientHeight / 2 + li.clientHeight / 2), behavior: "smooth" });
      } else if (seg.kind === "call") {
        const c = fl.rulings[seg.i].calls[seg.c];
        if (phase === "start") {
          S.pulses.push({ lane: laneOf(c), t0: S.axis, t1: S.axis + seg.axis, ms: c.ms, cached: c.cached, zero: seg.axis === 0 });
          if (!batch) {
            setBusyCall(c.name);
            pushLog({ tag: local(c) ? "sum" : "call", text: c.name });
          }
        } else if (!batch) {
          setLogs((x) => {
            const y = [...x];
            for (let i = y.length - 1; i >= 0; i--)
              if ((y[i].tag === "call" || y[i].tag === "sum") && y[i].text === c.name && !y[i].meta) {
                y[i] = { ...y[i], tag: local(c) ? "sum" : "back", meta: callMeta(c) };
                break;
              }
            return y;
          });
        }
      } else if (seg.kind === "rule") {
        const r = fl.rulings[seg.i];
        const sp = S.spans[S.spans.length - 1];
        if (sp) {
          sp.t1 = S.axis;
          sp.v = r.verdict;
        }
        setRuled((x) => (x.includes(seg.i) ? x : [...x, seg.i]));
        if (batch) return;
        setBusy(null);
        setStampV(r.verdict);
        pushLog({ tag: "rule", text: `${WORD[r.verdict]}: ${r.headline}`, v: r.verdict });
      }
      S.dirty = true;
    },
    [pushLog],
  );

  const finish = useCallback(() => {
    const S = sim.current;
    S.running = false;
    setStatus("done");
    setBusy(null);
    setAxisNow(S.axis);
    S.fit = { from: [S.span, S.offset], t: performance.now() };
    S.dirty = true;
  }, []);

  const reset = useCallback(() => {
    const S = sim.current;
    S.segs = plan(fRef.current);
    S.k = 0;
    S.pos = 0;
    S.axis = 0;
    S.pulses = [];
    S.spans = [];
    S.fit = null;
    S.span = 7000;
    S.offset = 0;
    S.dirty = true;
    setCur(-1);
    setLogs([]);
    setRuled([]);
    setBusy(null);
    setStampV(null);
    setAxisNow(0);
  }, []);

  const start = useCallback(() => {
    reset();
    const S = sim.current;
    S.started = true;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      // the whole run at once: every pulse, every ruling, the bus fitted to the run
      for (const seg of S.segs) {
        if (seg.kind === "call") {
          apply(seg, "start", true);
          S.axis += seg.axis;
        } else if (seg.kind !== "hold") apply(seg, "start", true);
      }
      const fl = fRef.current;
      setRuled(fl.rulings.map((_, i) => i));
      setCur(fl.rulings.length - 1);
      const last = fl.rulings[fl.rulings.length - 1];
      if (last) setLogs([{ id: 1, tag: "done", text: `${fl.rulings.length} claims ruled. Motion is reduced, so the whole run is shown at once.` }]);
      S.k = S.segs.length;
      S.span = Math.max(1000, S.axis + 400);
      S.offset = 0;
      S.running = false;
      setStatus("done");
      setAxisNow(S.axis);
      S.dirty = true;
      return;
    }
    S.running = true;
    S.paused = false;
    setStatus("running");
  }, [apply, reset]);

  // ---------- frame loop ----------
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastAxisPush = 0;
    const frame = (now: number) => {
      const S = sim.current;
      let dt = Math.min(64, now - last);
      last = now;
      if (S.running && !S.paused) {
        let guard = 0;
        while (dt > 0 && S.k < S.segs.length && guard++ < 200) {
          const seg = S.segs[S.k];
          if (seg.kind === "hold") {
            const take = Math.min(seg.real - S.pos, dt);
            S.pos += take;
            dt -= take;
            if (S.pos >= seg.real - 0.01) {
              S.k++;
              S.pos = 0;
            }
          } else if (seg.kind === "call") {
            if (S.pos === 0) apply(seg, "start");
            const need = seg.axis - S.pos;
            const avail = dt * S.speed;
            const take = Math.min(need, avail);
            S.pos += take;
            S.axis += take;
            dt -= take / S.speed;
            if (S.pos >= seg.axis - 0.01) {
              apply(seg, "end");
              S.k++;
              S.pos = 0;
            }
            S.dirty = true;
          } else {
            apply(seg, "start");
            S.k++;
            S.pos = 0;
          }
        }
        if (S.k >= S.segs.length) finish();
        S.offset = Math.max(0, S.axis - S.span * 0.82);
        if (now - lastAxisPush > 90) {
          lastAxisPush = now;
          setAxisNow(S.axis);
        }
      }
      if (S.fit) {
        const k = Math.min(1, (now - S.fit.t) / 900);
        const e = 1 - Math.pow(1 - k, 3);
        const to = Math.max(1000, S.axis + 300);
        S.span = S.fit.from[0] + (to - S.fit.from[0]) * e;
        S.offset = S.fit.from[1] * (1 - e);
        S.dirty = true;
        if (k >= 1) S.fit = null;
      }
      if (S.dirty) {
        paint();
        S.dirty = false;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apply, finish]);

  // ---------- the bus ----------
  const paint = useCallback(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth;
    const H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const cs = getComputedStyle(cv);
    const col = (n: string) => cs.getPropertyValue(n).trim() || "#ccc";
    const ink = col("--glass-ink");
    const dim = col("--glass-dim");
    const vc: Record<Verdict, string> = { holds: col("--g-holds"), differs: col("--g-differs"), breached: col("--g-differs"), changed: col("--g-changed"), doesnt_add_up: col("--g-dau"), cant_check: col("--g-cant"), under_review: col("--g-cant") };
    const S = sim.current;
    const top = 20;
    const LH = Math.max(24, (H - top - 6) / 4);
    const X = (t: number) => ((t - S.offset) / S.span) * W;
    ctx.font = `500 11px ${cs.fontFamily || "system-ui, sans-serif"}`;
    ctx.textBaseline = "middle";
    // grid: one line per second of recorded time
    const pps = W / (S.span / 1000);
    const step = [0.1, 0.2, 0.5, 1, 2, 5, 10].find((s) => pps * s >= 56) ?? 20;
    for (let t = Math.floor(S.offset / (step * 1000)) * step * 1000; t <= S.offset + S.span; t += step * 1000) {
      const x = Math.round(X(t)) + 0.5;
      ctx.strokeStyle = ink;
      ctx.globalAlpha = 0.09;
      ctx.beginPath();
      ctx.moveTo(x, top - 4);
      ctx.lineTo(x, H);
      ctx.stroke();
      // the time ticks are read, not decoration: full ink for contrast on the slip
      ctx.globalAlpha = 1;
      ctx.fillStyle = dim;
      ctx.fillText(`${+(t / 1000).toFixed(1)} s`, x + 4, 9);
    }
    ctx.globalAlpha = 1;
    for (let l = 1; l < 4; l++) {
      const y = top + l * LH + LH * 0.72;
      ctx.strokeStyle = ink;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(W, y + 0.5);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // the rulings lane: one hexagon per claim, coloured by its verdict
    const fl = fRef.current;
    for (const s of S.spans) {
      const x0 = X(s.t0);
      const x1 = Math.max(x0 + 14, X(s.t1 ?? S.axis));
      if (x1 < -10 || x0 > W + 10) continue;
      const y = top + 3;
      const hh = LH * 0.62;
      const c = s.v ? vc[s.v] : dim;
      const e = Math.min(5, (x1 - x0) / 3);
      ctx.beginPath();
      ctx.moveTo(x0, y + hh / 2);
      ctx.lineTo(x0 + e, y);
      ctx.lineTo(x1 - e, y);
      ctx.lineTo(x1, y + hh / 2);
      ctx.lineTo(x1 - e, y + hh);
      ctx.lineTo(x0 + e, y + hh);
      ctx.closePath();
      ctx.globalAlpha = s.v ? 0.2 : 0.07;
      ctx.fillStyle = c;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = c;
      ctx.lineWidth = 1;
      ctx.stroke();
      const n = String(s.i + 1).padStart(2, "0");
      const txt = s.v ? `${n} ${WORD[s.v].toLowerCase()}` : n;
      ctx.fillStyle = c;
      if (x1 - x0 > ctx.measureText(txt).width + 12) ctx.fillText(txt, x0 + 7, y + hh / 2 + 0.5);
      else if (x1 - x0 > ctx.measureText(n).width + 8) ctx.fillText(n, x0 + 5, y + hh / 2 + 0.5);
      void fl;
    }
    // calls
    for (const p of S.pulses) {
      let x0 = X(p.t0);
      let x1 = X(p.t1);
      if (x1 < -2 || x0 > W + 2) continue;
      const yl = top + p.lane * LH + LH * 0.72;
      const yh = yl - LH * 0.55;
      if (p.zero) {
        ctx.strokeStyle = ink;
        ctx.globalAlpha = 0.85;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(Math.round(x0) + 0.5, yl);
        ctx.lineTo(Math.round(x0) + 0.5, yh);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        continue;
      }
      if (x1 - x0 < 2) x1 = x0 + 2;
      ctx.fillStyle = ink;
      ctx.globalAlpha = p.cached ? 0.45 : 0.1;
      ctx.fillRect(x0, yh, x1 - x0, yl - yh);
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(x0, yl);
      ctx.lineTo(x0, yh);
      ctx.lineTo(x1, yh);
      ctx.lineTo(x1, yl);
      ctx.stroke();
      ctx.globalAlpha = 1;
      const label = p.cached ? "" : p.ms !== null ? `${fmtInt(p.ms)} ms` : "";
      if (label && x1 - x0 > ctx.measureText(label).width + 8) {
        ctx.fillStyle = ink;
        ctx.fillText(label, x0 + 4, yh + 8);
      }
      x0 = x1;
    }
    // playhead
    if (S.running) {
      const x = Math.round(X(S.axis)) + 0.5;
      ctx.strokeStyle = ink;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.moveTo(x, top - 6);
      ctx.lineTo(x, H - 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }, []);

  useEffect(() => {
    const on = () => {
      sim.current.dirty = true;
    };
    window.addEventListener("resize", on);
    window.addEventListener("sworn:theme", on);
    return () => {
      window.removeEventListener("resize", on);
      window.removeEventListener("sworn:theme", on);
    };
  }, []);

  // ---------- start when seen; take filings from the palette ----------
  useEffect(() => {
    const el = root.current;
    if (!el || !autoplay) return;
    const io = new IntersectionObserver(
      (es) => {
        if (es[0].isIntersecting && !sim.current.started) {
          start();
          io.disconnect();
        }
      },
      { threshold: 0, rootMargin: "0px 0px -35% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [autoplay, start]);

  const load = useCallback(
    async (slug: string) => {
      if (slug === fRef.current.slug) {
        start();
        return;
      }
      setStatus("loading");
      setErr(null);
      sim.current.running = false;
      try {
        const r = await fetch(`/api/bench/${encodeURIComponent(slug)}`);
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "That filing could not be loaded.");
        fRef.current = j;
        setF(j);
        start();
        const u = new URL(window.location.href);
        if (u.pathname === "/agent") {
          u.searchParams.set("f", slug);
          window.history.replaceState(null, "", u.toString());
        }
      } catch (e) {
        setErr((e as Error).message);
        setStatus("idle");
      }
    },
    [start],
  );
  // /agent is a cached page; the filing to put on the bench (?f=slug) is read here, in the browser
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get("f");
    if (want && /^[a-z0-9-]{1,40}$/.test(want) && want !== fRef.current.slug) load(want);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const w = window as unknown as { __swornBench?: boolean };
    w.__swornBench = true;
    const on = (e: Event) => load((e as CustomEvent<string>).detail);
    window.addEventListener("sworn:bench", on);
    return () => {
      w.__swornBench = false;
      window.removeEventListener("sworn:bench", on);
    };
  }, [load]);

  const togglePause = () => {
    const S = sim.current;
    if (!S.running) return;
    S.paused = !S.paused;
    setStatus(S.paused ? "paused" : "running");
  };
  const onKey = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.tagName === "INPUT") return;
    if (e.key === " " && sim.current.running) {
      e.preventDefault();
      togglePause();
    } else if (e.key.toLowerCase() === "r" && !e.metaKey && !e.ctrlKey) {
      start();
    }
  };

  // ---------- derived ----------
  const tally = useMemo(() => {
    const t: Record<string, number> = {};
    for (const i of ruled) {
      const v = f.rulings[i]?.verdict;
      if (!v) continue;
      const k = v === "breached" ? "differs" : v;
      t[k] = (t[k] ?? 0) + 1;
    }
    return t;
  }, [ruled, f]);
  const famState = useMemo(() => {
    const m: Record<string, { n: number; total: number; last: number | null; marks: Verdict[] }> = {};
    for (const fam of FAMILIES) m[fam.k] = { n: 0, total: 0, last: null, marks: [] };
    f.rulings.forEach((r, i) => {
      m[famOf(r.rule)].total++;
    });
    for (const i of ruled) {
      const r = f.rulings[i];
      const s = m[famOf(r.rule)];
      s.n++;
      s.last = i;
      s.marks.push(r.verdict);
    }
    return m;
  }, [ruled, f]);
  const r = cur >= 0 ? f.rulings[cur] : null;
  const sealed = f.rulings.filter((x) => x.inSeal).length;
  const n = f.rulings.length;
  const slips = [...ruled].reverse();
  const statusWord = status === "running" ? "running" : status === "paused" ? "paused" : status === "done" ? `done, ${(axisNow / 1000).toFixed(1)} s of calls` : status === "loading" ? "loading the filing" : "ready";

  return (
    <div className={`bench${compact ? " compact" : ""}`} ref={root} onKeyDown={onKey} data-status={status}>
      <div className="b-top">
        <div className="b-on">
          <span className="b-led" data-on={status === "running" ? "1" : undefined} aria-hidden="true" />
          <div>
            <p className="b-on-k">On the bench</p>
            <p className="b-on-v">
              {f.issuer} <span className="faint">{f.ticker}</span>, filed {fmtDate(f.filedDate)}
            </p>
          </div>
          <button type="button" className="b-key" onClick={() => window.dispatchEvent(new Event("sworn:palette"))}>
            Put another filing on
          </button>
        </div>
        <div className="b-ctrl">
          <div className="b-speed" role="radiogroup" aria-label="Replay speed">
            {SPEEDS.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={speed === s} className={speed === s ? "on" : undefined} onClick={() => setSpeed(s)}>
                {s}×
              </button>
            ))}
          </div>
          <button type="button" className="b-key" onClick={togglePause} disabled={status !== "running" && status !== "paused"} aria-pressed={status === "paused"}>
            {status === "paused" ? "Resume" : "Pause"}
          </button>
          <button type="button" className="b-key" onClick={start}>
            {sim.current.started ? "Run again" : "Run"}
          </button>
        </div>
      </div>
      {err && (
        <p className="b-err" role="alert">
          {err}
        </p>
      )}

      <div className="b-grid">
        {/* in: the filing */}
        <section className="b-col b-in" aria-label="The filing">
          <p className="b-lab">In: the filing</p>
          <div className="b-card">
            <p className="b-card-t">
              {f.issuer} <span>{f.ticker}</span>
            </p>
            <dl>
              <dt>Filed</dt>
              <dd>{fmtDate(f.filedDate)}</dd>
              <dt>Form</dt>
              <dd>
                Token Transparency {f.framework} v{f.ttfVersion}
              </dd>
              <dt>Written by</dt>
              <dd>{f.demo ? "Sworn (demonstration)" : f.authoredBy === "Issuer" ? "the issuer" : `${f.authoredBy}, from public sources`}</dd>
              <dt>Mint</dt>
              <dd className="anywhere">{short(f.mint, 5)}</dd>
            </dl>
          </div>
          <p className="b-lab">
            Claims the reader found <span className="faint">{n}</span>
          </p>
          <ol className="b-tape" ref={tapeList}>
            {f.rulings.map((x, i) => {
              const done = ruled.includes(i);
              return (
                <li key={x.claimId} data-i={i} className={`${i === cur && status !== "done" ? "active" : ""}${done ? " done v-" + x.verdict : ""}`}>
                  <span className="b-n">{i + 1}</span>
                  <span className="b-q">{x.quote}</span>
                  <span className="b-s">{x.sect}</span>
                </li>
              );
            })}
          </ol>
        </section>

        {/* the verifiers */}
        <section className="b-col b-mid" aria-label="Verifiers">
          <div className={`b-screen${stampV && stampV !== "holds" && stampV !== "cant_check" ? " flag" : ""}`} data-v={stampV ?? undefined}>
            <div className="b-scr-top">
              <span>{r ? `Claim ${cur + 1} of ${n}` : status === "loading" ? "Loading the filing" : `${n} claims to check`}</span>
              <span className="b-clock" aria-label="Recorded time of the calls so far">{(axisNow / 1000).toFixed(1)} s of calls</span>
            </div>
            {r ? (
              <>
                <p className="b-route">
                  <span>{r.sect || "claim"}</span>
                  <i aria-hidden="true" />
                  <span>
                    {r.ruleTitle.charAt(0).toUpperCase() + r.ruleTitle.slice(1)} check ({r.rule})
                  </span>
                  <i aria-hidden="true" />
                  <span className={ruled.includes(cur) ? `g-${r.verdict}` : "faint"}>{ruled.includes(cur) ? WORD[r.verdict] : "checking"}</span>
                </p>
                <p className="b-quote">&ldquo;{r.quote}&rdquo;</p>
              </>
            ) : (
              <p className="b-quote faint">{status === "idle" ? "The run starts when the bench is in view. Press Run to start it now." : ""}</p>
            )}
            <ul className="b-log" aria-live="off">
              {logs.map((l) => (
                <li key={l.id} className={`t-${l.tag}${l.v ? " g-" + l.v : ""}`}>
                  <span className="b-tag" aria-hidden="true">
                    {l.tag === "call" ? "→" : l.tag === "back" ? "←" : l.tag === "sum" ? "∑" : l.tag === "rule" ? "=" : "·"}
                  </span>
                  <span>
                    {l.text}
                    {l.meta ? <span className="b-meta"> {l.meta}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
            {stampV && stampV !== "cant_check" && r && (
              <span className={`b-stamp v-${stampV}`} aria-hidden="true">
                {WORD[stampV]}
                <small>{r.claimId.replace(/-c/, " c")}</small>
              </span>
            )}
            {status === "done" && (
              <p className="b-done">
                {f.issuer}: {TALLY.filter((t) => tally[t.v]).map((t) => `${tally[t.v]} ${t.label}`).join(", ")}.
              </p>
            )}
          </div>
          <div className="b-mods">
            {FAMILIES.map((fam) => {
              const s = famState[fam.k];
              const on = busy === fam.k;
              const lastR = s.last !== null ? f.rulings[s.last] : null;
              return (
                <div key={fam.k} className={`b-mod${on ? " busy" : ""}${s.total === 0 ? " idle" : ""}`} data-v={lastR && !on ? lastR.verdict : undefined}>
                  <div className="b-mod-h">
                    <span>{fam.name}</span>
                    <span className="b-mod-led" aria-hidden="true" />
                  </div>
                  <div className="b-mod-g">
                    {on && r ? (
                      <>
                        <span className="b-mod-c">{r.rule}</span>
                        <span className="b-mod-r">{busyCall || "reading the claim"}</span>
                      </>
                    ) : s.total === 0 ? (
                      <>
                        <span className="b-mod-c">{fam.range}</span>
                        <span className="b-mod-r">no claim of this kind</span>
                      </>
                    ) : lastR ? (
                      <>
                        <span className="b-mod-c">
                          {s.n} of {s.total} ruled
                        </span>
                        <span className={`b-mod-r g-${lastR.verdict}`} title={lastR.headline}>
                          {WORD[lastR.verdict]}: {lastR.headline}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="b-mod-c">{fam.range}</span>
                        <span className="b-mod-r">
                          {s.total} claim{s.total === 1 ? "" : "s"} waiting
                        </span>
                      </>
                    )}
                  </div>
                  <div className="b-ticks" aria-hidden="true">
                    {s.marks.map((m, i) => (
                      <i key={i} className={`mark m-${m}`} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* out: rulings */}
        <section className="b-col b-out" aria-label="Rulings">
          <p className="b-lab">
            Out: rulings{" "}
            <span className="faint">
              {ruled.length} of {n}
            </span>
          </p>
          <ul className="b-tally" aria-label="Rulings so far">
            {TALLY.map((t) => (
              <li key={t.v} className={tally[t.v] ? "lit" : undefined}>
                <span className={`stamp small v-${t.v}`} style={{ ["--rot" as any]: `${t.v === "holds" ? -2 : t.v === "differs" ? 1.5 : t.v === "changed" ? -1 : t.v === "doesnt_add_up" ? 2 : -2.5}deg` }}>
                  {WORD[t.v]} <b>×{tally[t.v] ?? 0}</b>
                </span>
              </li>
            ))}
          </ul>
          <ol className="b-slips" aria-live="polite">
            {slips.length === 0 && <li className="b-slip-empty">Rulings print here as each claim is checked.</li>}
            {slips.map((i) => {
              const x = f.rulings[i];
              return (
                <li key={x.claimId}>
                  <Link className={`b-slip v-${x.verdict}`} href={`/filings/${f.slug}#${x.claimId}`}>
                    <span className="b-slip-v">{WORD[x.verdict]}</span>
                    <span className="b-slip-id">
                      {x.sect} claim {i + 1}
                    </span>
                    <span className="b-slip-h">{x.headline}</span>
                    <span className="b-slip-hash">sha256 {x.rulingHash.slice(0, 20)}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
          <div className="b-seal">
            <b className="b-seal-n">
              {ruled.length}
              <small> of {n}</small>
            </b>
            <p>
              {f.sealId ? (
                sealed === n ? (
                  <>
                    All {n} ruling hashes are in seal <span className="nowrap">{f.sealId}</span> on Solana {f.sealCluster}.
                  </>
                ) : (
                  <>
                    {sealed} of {n} hashes are in seal <span className="nowrap">{f.sealId}</span>; {n - sealed} wait for the next seal.
                  </>
                )
              ) : (
                "Not sealed yet."
              )}
            </p>
          </div>
        </section>
      </div>

      <section className="b-bus" aria-label="Calls on the bus">
        <div className="b-bus-h">
          <p className="b-lab">Calls on the bus</p>
          <div className="b-legend">
            <span>
              <i className="lg-call" aria-hidden="true" /> one call, its recorded time
            </span>
            <span>
              <i className="lg-cache" aria-hidden="true" /> served from cache
            </span>
            <span>
              <i className="lg-zero" aria-hidden="true" /> worked out locally or not timed
            </span>
          </div>
        </div>
        <div className="b-bus-in">
          <ul className="b-lanes" aria-hidden="true">
            <li>rulings</li>
            <li>Solana RPC</li>
            <li>Coingecko</li>
            <li>local</li>
          </ul>
          <canvas ref={canvas} className="b-canvas" role="img" aria-label={`Timeline of ${f.rulings.reduce((s, x) => s + x.calls.length, 0)} recorded calls for ${f.issuer}'s ${n} claims`} />
        </div>
        <p className="b-note tiny">
          Replay of the worker&apos;s recorded run of {fmtDateTimeUtc(f.ruledAt)}, shown at {speed}× speed. Each bar is one call at the time it took then; the replay pauses between claims so you can read them. The reader ({f.model}) found {n} claims and the guard struck {f.struck}. Nothing on this bench calls Coingecko or Solana now.
        </p>
      </section>
    </div>
  );
}
