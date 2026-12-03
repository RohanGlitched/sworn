"use client";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import type { ChapterData, SheetBlock } from "@/app/_lib/site";

type SheetTable = SheetBlock & { title?: string };
import { fmtDate, fmtDateLong, fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import { addrGroups, explorerTx, rowClause, short, sourceName } from "@/lib/view/ui";

// "Watch one claim get checked": a pinned chapter of about three screens of scroll.
// Every visual state is a function of scroll progress, so the stamp and the seal are
// on the sheet whenever the reader is past them, however fast they scrolled.

const STEPS = ["The claim", "The chain", "The balance", "The ruling", "The seal"] as const;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const win = (p: number, a: number, b: number) => clamp((p - a) / (b - a));

type Vars = { tilt: number; pen: number; tape: number; sheetin: number; zero: number; fill: number; strike: number; stamp: number; seal: number };
// Sequenced, never crossfaded: the sheet is gone before the "0" comes in, and the "0" is gone before the sheet returns.
function varsAt(p: number): Vars {
  const tapeIn = ease(win(p, 0.2, 0.26)) * (1 - ease(win(p, 0.36, 0.39)));
  const sheetOut = ease(win(p, 0.39, 0.415)) * (1 - ease(win(p, 0.585, 0.61)));
  const zero = ease(win(p, 0.42, 0.45)) * (1 - ease(win(p, 0.555, 0.58)));
  return {
    tilt: 1 - ease(win(p, 0, 0.17)),
    pen: ease(win(p, 0.03, 0.15)),
    tape: tapeIn,
    sheetin: 1 - sheetOut,
    zero,
    fill: ease(win(p, 0.43, 0.55)),
    strike: ease(win(p, 0.61, 0.645)),
    stamp: ease(win(p, 0.64, 0.68)),
    seal: ease(win(p, 0.82, 0.88)),
  };
}
const FINAL: Vars = { tilt: 0, pen: 1, tape: 0, sheetin: 1, zero: 0, fill: 1, strike: 1, stamp: 1, seal: 1 };
const styleOf = (v: Vars) => Object.fromEntries(Object.entries(v).map(([k, x]) => [`--${k}`, x.toFixed(4)])) as CSSProperties;

/** The big stamp's two lines, by verdict. Only a ruling that asks says "explanation requested". */
function stampOf(d: ChapterData): { big: string; small: string } {
  if (d.verdict === "differs") return { big: "Differs", small: d.explanationRequested ? "Explanation requested" : "See the ruling" };
  if (d.verdict === "breached") return { big: "Breached", small: "Explanation requested" };
  if (d.verdict === "changed") return { big: "Changed", small: d.explanationRequested ? "Since filing, explanation requested" : "Since filing, nothing asked" };
  if (d.verdict === "holds") return { big: "Holds", small: "As filed" };
  return { big: "Can't check", small: "Nothing public settles it" };
}

function Sheet({ d, sealed, table }: { d: ChapterData; sealed?: boolean; table: SheetTable | null }) {
  const heads = table?.heads ?? ["Primary Function", "Chain", "Address", "Control"];
  const rows = table?.rows ?? [[d.role, "solana", d.address, ""]];
  const mark = table?.mark ?? 0;
  const ai = heads.findIndex((h) => /address/i.test(h));
  return (
    <div className="ch-sheet paper" aria-hidden="true">
      <p className="ch-sec">
        <span>{d.section}.</span> {table?.title ?? "Declared wallets"}
      </p>
      {rows.map((r, j) => (
        <Fragment key={j}>
        <div className={`ch-rec${j === mark ? " is-claim" : " dim"}`}>
          {r.map((c, k) => (
            <div key={k} className={k === ai && j === mark ? "ch-addr-cell" : undefined}>
              <span className="k">{heads[k]}</span>
              {k === ai && j === mark ? (
                <>
                  <span className="v ch-addr">
                    {addrGroups(c).map((x, i) => (
                      <span key={i}>{x}</span>
                    ))}
                  </span>
                </>
              ) : (
                <span className="v">{c}</span>
              )}
            </div>
          ))}
        </div>
        {j === mark && (
          <div className="ch-implied">
            <span className="k">Sworn reads</span>
            <span className="v">
              <span className="ch-clause">{rowClause(d.said) ?? "holds the token for this role"}</span>
              <span className="ch-insert">
                <b>‸</b> {d.headline.split(";")[0]}
              </span>
            </span>
          </div>
        )}
        </Fragment>
      ))}
      <div className={`ch-stamp v-${d.verdict}`}>
        <svg viewBox="0 0 460 190" role="img" aria-label={`Stamp: ${stampOf(d).big}. ${stampOf(d).small}. Rule ${d.rule}.`}>
          <defs>
            <filter id="chInk" x="-5%" y="-5%" width="110%" height="110%">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n" />
              <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.5 1.55" result="holes" />
              <feComposite in="SourceGraphic" in2="holes" operator="in" />
            </filter>
          </defs>
          <g filter="url(#chInk)">
            <rect x="8" y="8" width="444" height="174" rx="10" fill="none" strokeWidth="7" />
            <rect x="21" y="21" width="418" height="148" rx="5" fill="none" strokeWidth="2.5" />
            <text x="230" y="104" textAnchor="middle" className="st-big">
              {stampOf(d).big.toUpperCase()}
            </text>
            <text x="230" y="140" textAnchor="middle" className="st-small">
              {stampOf(d).small.toUpperCase()}
            </text>
            <text x="230" y="163" textAnchor="middle" className="st-tiny">
              {d.rule} {fmtDate(d.checkedAt).toUpperCase()} {d.slot ? `SLOT ${fmtInt(d.slot)}` : ""}
            </text>
          </g>
        </svg>
      </div>
      <div className="ch-notary">
        <div>
          <p className="serif ch-exam">Examined by Sworn</p>
          <p>{fmtDateTimeUtc(d.checkedAt)}</p>
        </div>
        <div className={`ch-seal${sealed ? " on" : ""}`}>
          <BlindSeal id={d.seal?.id ?? ""} count={d.seal?.count ?? 0} cluster={d.seal?.cluster ?? "devnet"} />
        </div>
      </div>
    </div>
  );
}

export function BlindSeal({ id, count, cluster }: { id: string; count: number; cluster: string }) {
  const crimp: string[] = [];
  const n = 48;
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n;
    const r = i % 2 ? 140 : 148;
    crimp.push(`${(150 + r * Math.cos(a)).toFixed(1)},${(150 + r * Math.sin(a)).toFixed(1)}`);
  }
  const ring = `SWORN REGISTER   SEAL ${id}   ${count} RULINGS   SOLANA ${cluster.toUpperCase()}   `;
  return (
    <svg className="blind-seal" viewBox="0 0 300 300" role="img" aria-label={`Blind seal ${id}, ${count} rulings, Solana ${cluster}`}>
      <defs>
        <path id={`ring-${id}`} d="M150 150 m -106 0 a 106 106 0 1 1 212 0 a 106 106 0 1 1 -212 0" />
      </defs>
      <g className="bs-lo" transform="translate(1.6 1.6)">
        <polygon points={crimp.join(" ")} />
        <circle cx="150" cy="150" r="124" />
        <circle cx="150" cy="150" r="84" />
        <text className="bs-ring">
          <textPath href={`#ring-${id}`}>{ring}</textPath>
        </text>
        <text x="150" y="160" textAnchor="middle" className="bs-id">
          {id}
        </text>
      </g>
      <g className="bs-hi" transform="translate(-1.2 -1.2)">
        <polygon points={crimp.join(" ")} />
        <circle cx="150" cy="150" r="124" />
        <circle cx="150" cy="150" r="84" />
        <text className="bs-ring">
          <textPath href={`#ring-${id}`}>{ring}</textPath>
        </text>
        <text x="150" y="160" textAnchor="middle" className="bs-id">
          {id}
        </text>
      </g>
    </svg>
  );
}

function Tape({ d, letter }: { d: ChapterData; letter: string }) {
  const sources = new Set(d.exhibits.map((e) => e.source)).size;
  return (
    <aside className="ch-tape" aria-hidden="true">
      <p className="t-head">Exhibit {letter}</p>
      <p className="t-sub">
        {d.issuer}, §{d.section}, rule {d.rule}
        <br />
        {fmtDateTimeUtc(d.checkedAt)}
      </p>
      {d.exhibits.map((e, i) => (
        <div className="t-ex" key={i}>
          <p className="t-l">
            <b>
              {letter}.{i + 1}
            </b>{" "}
            {sourceName(e.source)}
          </p>
          <p className="t-m">{e.name}</p>
          <p className="t-r">{e.label}</p>
          <p className="t-k">
            {e.ms !== null ? `${fmtInt(e.ms)} ms` : "time not recorded"}
            {e.slot ? `, slot ${fmtInt(e.slot)}` : ""}
            {e.sha ? `, sha256 ${e.sha.slice(0, 8)}` : ""}
          </p>
        </div>
      ))}
      <p className="t-end">
        {d.exhibits.length} exhibits from {sources} source{sources === 1 ? "" : "s"}, all kept
      </p>
    </aside>
  );
}

function Zero({ d }: { d: ChapterData }) {
  const t0 = Math.min(Date.parse(d.peak?.at ?? d.filedDate), Date.parse(d.filedDate));
  const t1 = Date.parse(d.checkedAt);
  const at = (iso: string) => clamp((Date.parse(iso.length === 10 ? iso + "T00:00:00Z" : iso) - t0) / (t1 - t0));
  const ticks = [
    d.peak && { at: d.peak.at, b: fmtDate(d.peak.at), s: `Peak: ${fmtInt(d.peak.balance)} ${d.ticker}` },
    d.largest && { at: d.largest.at, b: fmtDate(d.largest.at), s: `${fmtInt(-d.largest.change)} out` },
    d.last && { at: d.last.at, b: fmtDate(d.last.at), s: d.last.burn ? `Burned: ${fmtInt(-d.last.change)}` : `Last out: ${fmtInt(-d.last.change)}`, empty: true },
    { at: d.filedDate, b: fmtDate(d.filedDate), s: "Filing dated", filed: true },
    { at: d.checkedAt, b: fmtDate(d.checkedAt), s: "Checked" },
  ].filter(Boolean) as { at: string; b: string; s: string; empty?: boolean; filed?: boolean }[];
  const a = d.last ? at(d.last.at) : 0;
  const b = at(d.filedDate);
  return (
    <div className={`ch-zero v-${d.verdict}`} aria-hidden="true">
      <div className="z-num">0</div>
      <div className="z-said">
        <p className="k">The filing says</p>
        <p className="serif q">{d.said}</p>
        <p className="k">The chain shows</p>
        <p className="v">
          <b>0 {d.ticker}</b>
          {d.slot ? ` at slot ${fmtInt(d.slot)}` : ""}
        </p>
      </div>
      <div className="z-ruler">
        <div className="z-line">
          <i />
        </div>
        {d.emptyBeforeFiling !== null && (
          <div className="z-span" style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%` }}>
            <span>{d.emptyBeforeFiling} days empty before the filing was dated</span>
          </div>
        )}
        {d.emptiedAfterFiling !== null && (
          <div className="z-span after" style={{ left: `${b * 100}%`, width: `${(a - b) * 100}%` }}>
            <span>{d.emptiedAfterFiling} days after the filing was dated</span>
          </div>
        )}
        {ticks.map((t, i) => (
          <div key={i} className={`z-tick${t.filed ? " filed" : ""}${t.empty ? " empty" : ""}${i === ticks.length - 1 ? " end" : ""}${i === 0 ? " start" : ""}${i % 2 && i !== ticks.length - 1 ? " up" : ""}`} style={{ left: `${at(t.at) * 100}%` }}>
            <b>{t.b}</b>
            <span>{t.s}</span>
          </div>
        ))}
      </div>
      <ol className="z-list">
        {ticks.map((t, i) => (
          <li key={i} className={t.filed ? "filed" : t.empty ? "empty" : undefined}>
            <b>{t.b}</b> {t.s}
          </li>
        ))}
      </ol>
    </div>
  );
}

const owner = (d: ChapterData) => (d.role || "issuer").replace(/\s*(wallet|multisig)$/i, "");
const amt = (n: number, t: string) => `${fmtInt(Math.round(n))} ${t}`;

function captions(d: ChapterData) {
  const addr = short(d.address, 4);
  const lastOut = d.last ? (d.last.burn ? `Its last ${d.ticker} was burned on ${fmtDate(d.last.at)}: ${amt(-d.last.change, d.ticker)}.` : `Its last ${d.ticker} left on ${fmtDate(d.last.at)}: ${amt(-d.last.change, d.ticker)} to ${d.last.toRole ? `the declared ${d.last.toRole}` : short(d.last.to, 4)}.`) : "";
  const ruled =
    d.verdict === "differs" || d.verdict === "breached"
      ? {
          h: `Ruled: ${d.verdict === "breached" ? "breached" : "differs"}. Explanation requested.`,
          p: `The filing says this wallet holds the ${owner(d)}'s ${d.ticker}; the chain shows none since ${fmtDate(d.last?.at)}. That is an unexplained discrepancy, not an accusation: there may be a good reason, such as a new wallet the filing doesn't name. The ruling asks ${d.issuer} for an explanation.`,
        }
      : d.verdict === "changed"
        ? {
            h: d.explanationRequested ? "Ruled: changed since filing. Explanation requested." : "Ruled: changed since filing. Nothing asked.",
            p: `The filing's words held when it was dated${d.balanceAtFiling ? `: the wallet had ${amt(d.balanceAtFiling, d.ticker)} on ${fmtDate(d.filedDate)}` : ""}. The chain has moved since: ${d.headline}. ${d.explanationRequested ? `The move crosses what the filing declared, so the ruling asks ${d.issuer} to explain.` : "A change after filing is recorded, not charged; nothing is asked of the issuer unless a move crosses wallet roles or a dated commitment has passed."}`,
          }
        : { h: `Ruled: ${d.verdict === "holds" ? "holds" : "can't check"}.`, p: d.headline };
  return [
    {
      h: `${d.issuer}'s filing says this wallet holds the ${owner(d)}'s ${d.ticker}.`,
      p: `Section ${d.section} of the filing of ${fmtDateLong(d.filedDate)} lists the ${d.role || "declared wallet"}, ${addr}, among the wallets that hold ${d.ticker}.`,
    },
    {
      h: `${d.exhibits.length} calls to Solana and Coingecko.`,
      p: "Each call is kept as an exhibit: what was asked, the slot, the time it took and a hash of the reply, so anyone can run it again and get the same answer.",
    },
    {
      h: `The wallet holds 0 ${d.ticker}.`,
      p: [
        d.peak ? `It held ${amt(d.peak.balance, d.ticker)} on ${fmtDate(d.peak.at)}.` : "",
        d.emptyBeforeFiling === null && d.balanceAtFiling !== null ? `On ${fmtDate(d.filedDate)}, the day the filing is dated, it held ${amt(d.balanceAtFiling, d.ticker)}.` : "",
        d.burned > 0 && !d.last?.burn ? `${amt(d.burned, d.ticker)} of it was burned.` : "",
        lastOut,
        d.emptyBeforeFiling !== null ? `On ${fmtDate(d.filedDate)}, the day the filing is dated, it had been empty for ${d.emptyBeforeFiling} days.` : "",
        d.emptiedAfterFiling !== null ? `It emptied ${d.emptiedAfterFiling} days after the filing was dated.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    },
    ruled,
    {
      h: "Sealed on Solana devnet.",
      p: d.seal ? `This ruling's hash is one of ${fmtInt(d.seal.count)} leaves under one Merkle root, written to Solana ${d.seal.cluster} in a memo. Your browser can recompute the root and find the memo; a ruling changed later would no longer match it.` : "The notary seals every ruling under one Merkle root in a Solana devnet memo.",
    },
  ];
}

function Facts({ d, step }: { d: ChapterData; step: number }) {
  if (step === 4 && d.seal)
    return (
      <dl className="ch-facts">
        <dt>Seal</dt>
        <dd>{d.seal.id}</dd>
        <dt>Root</dt>
        <dd className="code">{short(d.seal.root, 8)}</dd>
        <dt>Memo</dt>
        <dd>{d.seal.tx ? <a href={explorerTx(d.seal.tx, d.seal.cluster)}>{short(d.seal.tx, 6)}</a> : "pending"}, Solana {d.seal.cluster}</dd>
      </dl>
    );
  if (step === 3)
    return (
      <dl className="ch-facts">
        <dt>Rule</dt>
        <dd>
          {d.rule}, {d.ruleTitle.toLowerCase()}
        </dd>
        <dt>Finding</dt>
        <dd>{d.headline}</dd>
      </dl>
    );
  return null;
}

export function Chapter({ d, letter, table }: { d: ChapterData; letter: string; table: SheetTable | null }) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<"motion" | "still">("still");
  const caps = captions(d);

  useEffect(() => {
    const rm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pick = () => setMode(rm.matches ? "still" : "motion");
    pick();
    rm.addEventListener("change", pick);
    return () => rm.removeEventListener("change", pick);
  }, []);

  useEffect(() => {
    if (mode !== "motion") return;
    const el = root.current;
    const st = stage.current;
    if (!el || !st) return;
    let raf = 0;
    let last = -1;
    const run = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      const p = clamp(-r.top / Math.max(1, total));
      if (Math.abs(p - last) < 0.0005) return;
      last = p;
      const v = varsAt(p);
      for (const [k, x] of Object.entries(v)) st.style.setProperty(`--${k}`, x.toFixed(4));
      const s = Math.min(4, Math.floor(p / 0.2 + 0.0001));
      setStep((o) => (o === s ? o : s));
    };
    // When the reader stops scrolling inside the chapter, ease to the nearest step (300 ms), so no one sits on a half frame.
    let idle: ReturnType<typeof setTimeout> | null = null;
    let snapping = false;
    let snapRaf = 0;
    const snap = () => {
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      if (total <= 0) return;
      const p = -r.top / total;
      if (p <= 0.02 || p >= 0.98) return;
      const s = Math.min(4, Math.floor(p / 0.2));
      const target = s * 0.2 + 0.1;
      if (Math.abs(p - target) < 0.012) return;
      const from = window.scrollY;
      const to = from + (target - p) * total;
      const t0 = performance.now();
      snapping = true;
      const stepFn = (t: number) => {
        const k = Math.min(1, (t - t0) / 300);
        window.scrollTo(0, from + (to - from) * (1 - Math.pow(1 - k, 3)));
        if (k < 1) snapRaf = requestAnimationFrame(stepFn);
        else setTimeout(() => (snapping = false), 60);
      };
      snapRaf = requestAnimationFrame(stepFn);
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(run);
      if (snapping) return;
      if (idle) clearTimeout(idle);
      idle = setTimeout(snap, 180);
    };
    const stopSnap = () => {
      if (!snapping) return;
      cancelAnimationFrame(snapRaf);
      snapping = false;
    };
    run();
    window.addEventListener("scroll", kick, { passive: true });
    window.addEventListener("resize", kick);
    window.addEventListener("wheel", stopSnap, { passive: true });
    window.addEventListener("touchstart", stopSnap, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(snapRaf);
      if (idle) clearTimeout(idle);
      window.removeEventListener("scroll", kick);
      window.removeEventListener("resize", kick);
      window.removeEventListener("wheel", stopSnap);
      window.removeEventListener("touchstart", stopSnap);
    };
  }, [mode]);

  const jump = (i: number) => {
    const el = root.current;
    if (!el) return;
    const total = el.offsetHeight - window.innerHeight;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + total * (i * 0.2 + 0.1), behavior: "smooth" });
  };

  if (mode === "still") {
    // the storyboard: every beat as a still, top to bottom
    const stills: Vars[] = [
      { ...FINAL, strike: 0, stamp: 0, seal: 0, tilt: 0.4 },
      { ...FINAL, strike: 0, stamp: 0, seal: 0, tape: 1 },
      { ...FINAL, zero: 1, sheetin: 0 },
      { ...FINAL, seal: 0 },
      FINAL,
    ];
    return (
      <section className="chapter still" id="chapter" aria-labelledby="ch-title">
        <div className="wrap">
          <h2 id="ch-title" className="ch-kick">
            Watch one claim get checked
          </h2>
          <ol className="ch-board">
            {caps.map((c, i) => (
              <li key={i} className="ch-frame">
                <div className="ch-cap">
                  <p className="ch-step">
                    {i + 1} of 5, {STEPS[i].toLowerCase()}
                  </p>
                  <h3>{c.h}</h3>
                  <p className="soft">{c.p}</p>
                  <Facts d={d} step={i} />
                </div>
                <div className="ch-visual" style={styleOf(stills[i])}>
                  {i === 2 ? <Zero d={d} /> : <Sheet d={d} sealed={i === 4} table={table} />}
                  {i === 1 && <Tape d={d} letter={letter} />}
                </div>
              </li>
            ))}
          </ol>
          <div className="actions ch-end">
            <Link className="btn btn-paper" href={`/filings/${d.slug}#${d.claimId}`}>
              Open the {d.issuer} ruling
            </Link>
            <Link className="btn" href={`/notices`}>
              See every notice
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="chapter motion" id="chapter" aria-labelledby="ch-title" ref={root}>
      <div className="ch-stage" ref={stage} style={styleOf(varsAt(0))}>
        <div className="wrap ch-grid">
          <div className="ch-text">
            <h2 id="ch-title" className="ch-kick">
              Watch one claim get checked
            </h2>
            <ol className="ch-rail" aria-label="Steps">
              {STEPS.map((s, i) => (
                <li key={s} className={i === step ? "on" : i < step ? "done" : undefined}>
                  <button type="button" onClick={() => jump(i)} aria-current={i === step ? "step" : undefined}>
                    {s}
                  </button>
                </li>
              ))}
            </ol>
            <div className="ch-cap" aria-live="polite">
              <h3 key={`h${step}`}>{caps[step].h}</h3>
              <p className="soft" key={`p${step}`}>
                {caps[step].p}
              </p>
              <Facts d={d} step={step} />
              {step === 4 && (
                <div className="actions" style={{ marginTop: 16 }}>
                  <Link className="btn btn-paper" href={`/filings/${d.slug}#${d.claimId}`}>
                    Open the {d.issuer} ruling
                  </Link>
                </div>
              )}
            </div>
          </div>
          <div className="ch-visual">
            <Sheet d={d} sealed={step === 4} table={table} />
            <Tape d={d} letter={letter} />
            <Zero d={d} />
          </div>
        </div>
      </div>
    </section>
  );
}
