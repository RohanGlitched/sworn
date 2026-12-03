import Link from "next/link";
import type { CSSProperties } from "react";
import type { HeroRow, HeroWindow } from "@/app/_lib/home";
import { I, Mark } from "@/components/ui/Icons";
import { Dot, Pie, Pill, Strip, Tile, V } from "@/components/ui/verdict";
import { CG_API, GT_SITE, short } from "@/lib/view/ui";
import { HeroTilt } from "./HeroTilt";

const fmt = (n: number, dp = 0) => n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const hm = (iso: string) => new Date(iso).toISOString().slice(11, 16);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => {
  const d = new Date(iso.length === 10 ? iso + "T00:00:00Z" : iso);
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const dayNoYear = (iso: string) => day(iso).replace(/ \d{4}$/, "");

// The load sequence: about 3.4 s, once, and only on a full page load (it runs as the HTML is parsed,
// before hydration). Every value it shows is the final real value. Reduced motion skips it.
const SEQ = `(function(){try{var d=document.documentElement;if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;var at=function(ms,f){setTimeout(f,ms)};var add=function(c){d.classList.add(c)};add('seq');requestAnimationFrame(function(){requestAnimationFrame(function(){add('go')})});
var cnt=[].slice.call(document.querySelectorAll('.win .cnt'));var nf=function(n,dp){return Number(n).toLocaleString('en-US',{minimumFractionDigits:dp,maximumFractionDigits:dp})};cnt.forEach(function(el){el.textContent=nf(+el.dataset.from,+el.dataset.dp)});
var ty=[].slice.call(document.querySelectorAll('.win .type'));ty.forEach(function(el){el.dataset.full=el.textContent;el.textContent=''});
function count(el){var f=+el.dataset.from,t=+el.dataset.to,dp=+el.dataset.dp,dl=+el.dataset.at;setTimeout(function(){var t0=performance.now();function st(now){var k=Math.min(1,(now-t0)/800),e=1-Math.pow(1-k,3);el.textContent=nf(k<1?f+(t-f)*e:t,dp);if(k<1)requestAnimationFrame(st)}requestAnimationFrame(st)},dl)}
function type(el,dl){var s=el.dataset.full,i=0;setTimeout(function tick(){i+=1;el.textContent=s.slice(0,i);if(i<s.length)setTimeout(tick,22)},dl)}
at(650,function(){add('s-row')});at(750,function(){add('s-check')});at(950,function(){add('s1')});at(1300,function(){add('s2');cnt.forEach(count)});at(2350,function(){add('s3')});at(2650,function(){add('s-land')});at(2800,function(){ty.forEach(function(el,i){type(el,i*120)})});at(3350,function(){add('s-done')});
at(4300,function(){['seq','s-row','s-check','s1','s2','s3','s-land','s-done'].forEach(function(c){d.classList.remove(c)});ty.forEach(function(el){el.textContent=el.dataset.full});cnt.forEach(function(el){el.textContent=nf(+el.dataset.to,+el.dataset.dp)})})}catch(e){}})();`;

export function Hero({ w, strip }: { w: HeroWindow; strip?: React.ReactNode }) {
  const f = w.featured;
  return (
    <section className="hero" aria-labelledby="hero-h">
      <div className="hero-bg" aria-hidden="true">
        <div className="grid" />
        <div className="toplight" />
      </div>
      <div className="wrap hero-copy">
        {w.latency ? (
          <Link className="announce rise" style={{ "--d": "0ms" } as CSSProperties} href="#live">
            <span className="tag">
              <i className="pulse" aria-hidden="true" />
              Live demo
            </span>
            <span className="an-t">
              <span className="opt-m">A broken lock, caught and sealed</span>
              <span className="only-m">Breach caught and sealed</span> in {(w.latency.sealMedian / 1000).toFixed(1)} s median
            </span>
            <I name="arrow" className="arrow" />
          </Link>
        ) : null}
        <h1 className="h-display rise" id="hero-h" style={{ "--d": "60ms" } as CSSProperties}>
          <span className="l">Token disclosures,</span> <span className="l">checked against the chain</span>
        </h1>
        <p className="lede rise" style={{ "--d": "130ms" } as CSSProperties}>
          Sworn reads each Solana token&apos;s transparency filing, tests the claims it finds against Coingecko and the chain, and seals a ruling anyone can verify.
        </p>
        <div className="cta rise" style={{ "--d": "190ms" } as CSSProperties}>
          <Link className="btn btn-primary" href="/register">
            Open the register
          </Link>
          <Link className="btn btn-ghost" href="#live">
            <span>
              Watch a breach<span className="opt-m"> get caught</span>
            </span>
          </Link>
        </div>
        <ul className="trust rise" style={{ "--d": "250ms" } as CSSProperties} aria-label="Data sources">
          <li>
            <span>Data from</span>
            <a href={CG_API} rel="noopener">
              Coingecko
            </a>
          </li>
          <li>
            <span>On-chain from</span>
            <a href={GT_SITE} rel="noopener">
              GeckoTerminal
            </a>
            <span>and</span>
            <a href="https://solana.com" rel="noopener">
              Solana
            </a>
          </li>
          <li>
            <span>Filings from</span>
            <a href="https://blockworks.com/token-transparency" rel="noopener">
              Blockworks
            </a>
          </li>
        </ul>
        {strip}
      </div>

      <div className="stage" id="app">
        <div className="beam" aria-hidden="true" />
        <div className="wrap wrap-wide">
          <div className="win" id="win" role="img" aria-label={f ? `The Sworn app: the register of Solana token filings, with ${f.issuer}'s ${f.sect} ruling open: ${V[f.verdict].n}, ${f.headline}` : "The Sworn app: the register of Solana token filings"}>
            <Side w={w} />
            <section className="pane list">
              <div className="bar">
                <div className="bar-l">
                  <strong>Register</strong>
                  <span className="tabs">
                    <b>All filings</b>
                    <span>Findings</span>
                    <span>Watched</span>
                  </span>
                </div>
                <div className="bar-r">
                  <span className="ico">
                    <I name="filter" />
                  </span>
                  <span className="ico">
                    <I name="display" />
                  </span>
                </div>
              </div>
              <Rows rows={w.rows} sel={f?.slug ?? ""} />
            </section>
            <section className="pane detail">{f ? <Detail w={w} /> : null}</section>
          </div>
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: SEQ }} />
      <HeroTilt />
    </section>
  );
}

function Side({ w }: { w: HeroWindow }) {
  return (
    <aside className="side">
      <div className="ws">
        <span className="ws-logo">
          <Mark className="" />
        </span>
        <span className="ws-name">Sworn</span>
        <I name="chev" className="chev" />
        <span className="ws-act">
          <I name="search" />
        </span>
      </div>
      <ul className="side-list">
        <li className="on">
          <I name="list" />
          Register<em>{w.filings}</em>
        </li>
        <li>
          <I name="bell" />
          Notices{w.openNotices ? <em>{w.openNotices}</em> : null}
        </li>
        <li>
          <I name="eye" />
          Watcher<i className="live" aria-hidden="true" />
        </li>
        <li>
          <I name="log" />
          Agent log
        </li>
        <li>
          <I name="seal" />
          Seals
        </li>
      </ul>
      <div className="side-h">
        Watching <I name="caret" />
      </div>
      <ul className="side-list sub">
        {w.watching.map((r) => (
          <li key={r.slug}>
            <Tile ticker={r.ticker} size="sm" />
            {r.issuer}
          </li>
        ))}
        <li>
          <Tile ticker="EXHBT" size="sm" />
          EXHBT demo lock
        </li>
      </ul>
      <div className="side-h">
        Sources <I name="caret" />
      </div>
      <ul className="side-list sub">
        <li>
          <i className="sq" style={{ "--c": "#8dc63f" } as CSSProperties} />
          Coingecko Pro API
        </li>
        <li>
          <i className="sq" style={{ "--c": "#9945ff" } as CSSProperties} />
          Solana mainnet
        </li>
        <li>
          <i className="sq" style={{ "--c": "#14f195" } as CSSProperties} />
          Solana devnet
        </li>
      </ul>
      <div className="side-foot">
        {w.lastHourly ? (
          <div className="row">
            <Dot c="var(--v-holds)" />
            Last run {hm(w.lastHourly.at)} UTC
          </div>
        ) : null}
        <div className="row">
          <span className="k">Every hour</span>at :05 UTC
        </div>
        {w.watcherMode ? (
          <div className="row">
            <span className="k">Watcher</span>
            {w.watcherMode.replace(/ \+ .*/, "")}
          </div>
        ) : null}
      </div>
    </aside>
  );
}

function Rows({ rows, sel }: { rows: HeroRow[]; sel: string }) {
  const findings = rows.filter((r) => r.group === "changed").sort((a, b) => Number(b.slug === sel) - Number(a.slug === sel) || (b.counts?.changed ?? 0) - (a.counts?.changed ?? 0));
  const clean = rows.filter((r) => r.group === "clean").sort((a, b) => (a.ruledAt < b.ruledAt ? 1 : -1));
  const held = rows.filter((r) => r.group === "explain" || r.group === "review");
  const row = (r: HeroRow) => {
    const c = r.counts;
    return (
      <div key={r.slug} className={`row${r.slug === sel ? " sel" : ""}${r.group === "changed" ? "" : " clean"}`}>
        <Pie counts={c} />
        <span className="nm">
          {r.issuer}
          <small>{r.ticker}</small>
        </span>
        {r.group === "changed" && c ? <Pill v="changed" label={`${c.changed} changed`} /> : r.group === "review" && c ? <Pill v="under_review" label={`${c.under_review} held for hand-check`} /> : <Strip marks={r.strip} />}
        <span className="when">{hm(r.ruledAt)}</span>
      </div>
    );
  };
  return (
    <div className="rows">
      <div className="grp">
        <Dot v="changed" />
        Changed since filing<span className="n">{findings.length}</span>
      </div>
      {findings.map(row)}
      <div className="grp clean">
        <Dot v="holds" />
        No findings<span className="n">{clean.length}</span>
      </div>
      {clean.map(row)}
      {held.length ? (
        <>
          <div className="grp clean">
            <Dot v="under_review" />
            Held for hand-check<span className="n">{held.length}</span>
          </div>
          {held.map(row)}
        </>
      ) : null}
    </div>
  );
}

function Detail({ w }: { w: HeroWindow }) {
  const f = w.featured!;
  const seal = w.seal;
  const T = f.ticker;
  const props: [string, React.ReactNode][] = [
    [
      "Verdict",
      <span className="land" key="v">
        <Dot v={f.verdict} />
        {V[f.verdict].n}
      </span>,
    ],
    ["Rule", <><I name="gavel" />Rule {f.rule}, version {f.ruleVersion}</>],
    ["Decided by", <><I name="cube" />Decided by {f.decidedBy.length ? f.decidedBy.join(", ") : "chain"}</>],
    ...(f.tolerance ? ([["Tolerance", <><I name="filter" />Tolerance {f.tolerance}</>]] as [string, React.ReactNode][]) : []),
    ["Checked", <><I name="clock" />{hm(f.checkedAt)} UTC, {dayNoYear(f.checkedAt)}</>],
    ...(f.slot ? ([["Slot", <><I name="seal" />Slot {fmt(f.slot)}</>]] as [string, React.ReactNode][]) : []),
  ];
  const filing: [string, React.ReactNode][] = [
    ["Issuer", <><Tile ticker={T} size="sm" />{f.issuer} <span className="dim">{T}</span></>],
    ["Filed", <><I name="doc" />Filed {day(f.filedDate)}</>],
    ["Written by", <><I name="shield" />{f.authoredBy === "Issuer" ? "Written by the issuer" : `Prepared by ${f.authoredBy}`}</>],
    ["Framework", <><I name="list" />TTF {f.framework}, v{f.ttfVersion}</>],
    ...(f.model ? ([["Reader", <><I name="spark" />{f.model}</>]] as [string, React.ReactNode][]) : []),
  ];
  const prop = (list: [string, React.ReactNode][]) =>
    list.map(([k, v]) => (
      <div className="prop" title={k} key={k}>
        <span className="v">{v}</span>
      </div>
    ));
  const icon = /burn/i.test(f.headline) ? "flame" : f.verdict === "holds" ? "check" : "spark";
  return (
    <>
      <div className="dt-bar">
        <span className="crumb">
          <span className="opt">Register</span>
          <span className="sep opt">›</span>
          <Tile ticker={T} size="sm" />
          <b>{f.issuer}</b>
          <span className="sep">›</span>
          <span>{f.sect}</span>
          <span className="sep opt">›</span>
          <span className="opt">{f.claimId}</span>
        </span>
        <span className="status">
          <i className="pulse" aria-hidden="true" />
          <span className="st-now">
            Checking {f.issuer} {f.sect}
          </span>
          <span className="st-done">Checked {hm(f.checkedAt)} UTC</span>
        </span>
        <span className="nav-n">
          <span>
            {f.index} / {f.of}
          </span>
          <span className="ico box">
            <I name="up" />
          </span>
          <span className="ico box">
            <I name="down" />
          </span>
        </span>
      </div>
      <div className="dt-body">
        <div className="dt-main">
          <div className="badges">
            <span className="land">
              <Pill v={f.verdict} lg />
            </span>
            <span className="chip sq1">{f.rule}</span>
            <span className="chip sq1">
              <I name="link" />
              {f.exhibits} exhibits
            </span>
          </div>
          <h3 className="dt-title sq1">&ldquo;{f.quote.length > 160 ? f.quote.slice(0, 157).replace(/\s+\S*$/, "") + " …" : f.quote}&rdquo;</h3>
          <p className="dt-src sq1">
            Quoted from {f.sect} of {f.issuer}&apos;s filing of {day(f.filedDate)}, {f.authoredBy === "Issuer" ? "written by the issuer" : `prepared by ${f.authoredBy}`}.
          </p>
          <div className="finding sq2">
            <div className="finding-h sq3" style={{ "--c": V[f.verdict].c } as CSSProperties}>
              <I name={icon} />
              {f.headline}
            </div>
            {f.cmp.kind === "num" ? (
              <>
                <div className="cmp">
                  <div>
                    <div className="k">
                      Filing says<span className="u-m"> ({T})</span>
                    </div>
                    <div className="v">
                      <span className="cnt" data-from={f.cmp.filed} data-to={f.cmp.filed} data-dp={0} data-at={0} suppressHydrationWarning>
                        {fmt(f.cmp.filed)}
                      </span>
                      <small>{T}</small>
                    </div>
                    <div className="s">{f.cmp.filedSub}</div>
                  </div>
                  <div>
                    <div className="k">
                      Chain shows<span className="u-m"> ({T})</span>
                    </div>
                    <div className="v">
                      <span className="cnt" data-from={f.cmp.filed} data-to={f.cmp.now} data-dp={f.cmp.dp} data-at={420} suppressHydrationWarning>
                        {fmt(f.cmp.now, f.cmp.dp)}
                      </span>
                      <small>{T}</small>
                    </div>
                    <div className="s">{f.cmp.nowSub}</div>
                  </div>
                </div>
                <div className="meter">
                  <div className="meter-t" style={{ "--left": `${f.cmp.leftPct.toFixed(2)}%` } as CSSProperties}>
                    <i />
                    <b />
                  </div>
                  <div className="meter-l sq3">
                    <span>{f.cmp.leftLabel}</span>
                    <span>{f.cmp.downLabel}</span>
                  </div>
                </div>
              </>
            ) : (
              <div className="cmp text">
                <div>
                  <div className="k">Filing says</div>
                  <p className="t">{f.said}</p>
                </div>
                <div>
                  <div className="k">Chain shows</div>
                  <p className="t">{f.shows.length > 180 ? f.shows.slice(0, 177).replace(/\s+\S*$/, "") + " …" : f.shows}</p>
                </div>
              </div>
            )}
          </div>
          {f.price ? (
            <div className="sq3">
              <div className="cg-card">
                <span className="lg">
                  <I name="gecko" />
                </span>
                <div>
                  <div className="k">Coingecko price</div>
                  <div className="v">${f.price.usd}</div>
                </div>
                {f.price.delta != null ? (
                  <div className="r">
                    <div className="k">{f.price.delta < 0 ? "Supply drop" : "Change"} at that price</div>
                    <div className="v">
                      {f.price.delta < 0 ? "−" : "+"}${fmt(Math.abs(f.price.delta), 2)}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
          {seal ? (
            <div className="seal seal-m">
              <div className="seal-h">
                <I name="seal" />
                Sealed on devnet in {seal.id}
                <span className="btn-xs">Verify in browser</span>
              </div>
              <dl className="kv">
                <dt>Merkle root</dt>
                <dd className="mono type" suppressHydrationWarning>{short(seal.root, 10)}</dd>
                <dt>Ruling hash</dt>
                <dd className="mono type" suppressHydrationWarning>{short(f.rulingHash, 10)}</dd>
                <dt>Devnet tx</dt>
                <dd className="mono type" suppressHydrationWarning>{short(seal.tx, 10)}</dd>
              </dl>
            </div>
          ) : null}
          <div className="sec-h sq3">
            Evidence<span>{f.exhibits} exhibits, every call kept</span>
          </div>
          <ul className="feed">
            {f.feed.map((x, i) => (
              <li className="sq3" style={{ "--i": i + 1 } as CSSProperties} key={i}>
                <span className={`ex ${x.icon === "gecko" ? "cg" : x.icon === "flame" ? "burn" : ""}`}>
                  <I name={x.icon} />
                </span>
                <span className="t">
                  <b>{x.title}</b>
                  <span className="sub">{x.sub}</span>
                </span>
                <span className="ms">{x.right}</span>
              </li>
            ))}
          </ul>
          {f.note ? <p className="note sq3">{f.note}</p> : null}
        </div>
        <aside className="dt-props">
          <div>
            <div className="props-h">Ruling</div>
            {prop(props)}
          </div>
          {seal ? (
            <div>
              <div className="props-h">Sealed on Solana devnet</div>
              {prop([
                ["Seal", <><I name="seal" />{seal.id}, {fmt(seal.count)} rulings</>],
                ["Merkle root", <><span className="pk">Root</span><span className="mono type" suppressHydrationWarning>{short(seal.root, 8)}</span></>],
                ["Ruling hash", <><span className="pk">Ruling</span><span className="mono type" suppressHydrationWarning>{short(f.rulingHash, 8)}</span></>],
                ["Devnet tx", <><span className="pk">Tx</span><span className="mono type" suppressHydrationWarning>{short(seal.tx, 8)}</span></>],
              ])}
              <span className="btn-xs v-btn">
                <I name="shield" />
                Verify in browser
              </span>
            </div>
          ) : null}
          <div>
            <div className="props-h">Filing</div>
            {prop(filing)}
          </div>
        </aside>
      </div>
    </>
  );
}
