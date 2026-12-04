import Link from "next/link";
import type { CSSProperties } from "react";
import { Hero } from "@/components/home/Hero";
import { AgentFeature } from "@/components/home/AgentFeature";
import { Journey } from "@/components/home/Journey";
import { HOW_IT_WORKS } from "@/app/_lib/architecture";
import { CgStrip } from "@/components/home/CgStrip";
import { getStore } from "@/lib/core/store";
import { BreachDemo } from "@/components/home/BreachDemo";
import { VerifySeal } from "@/components/ui/VerifySeal";
import { Copy } from "@/components/ui/Copy";
import { Attribution } from "@/components/ui/Attribution";
import { I, type IconName } from "@/components/ui/Icons";
import { Pill, Tile, V } from "@/components/ui/verdict";
import { coingeckoDepth, declaredWallets, demoFacts, heroWindow, pipelineFor, verdictCards } from "@/app/_lib/home";
import { RULE_TITLES, siteFacts, SITE_URL } from "@/app/_lib/site";
import { TIERS } from "@/app/_lib/tiers";
import { getEval, getHeartbeat } from "@/lib/server/data";
import { contactEmail } from "@/lib/core/notices";
import { STAGE_AMOUNT } from "@/lib/core/demo";
import type { Verdict } from "@/lib/core/types";
import { CG_API, GT_SITE, explorerTx, short } from "@/lib/view/ui";
import { hourlyLine, type AwakeInfo } from "@/lib/view/hourly";

// Static, rebuilt at most every two minutes from the published files: no page render per visitor.
export const revalidate = 120;

const fmt = (n: number) => n.toLocaleString("en-US");

const MEANS: Record<Exclude<Verdict, "under_review">, string> = {
  holds: "The chain or Coingecko shows what the filing says, within the tolerance the rule states.",
  differs: "The chain shows something else. The ruling asks the issuer to explain, and a notice is filed.",
  breached: "A promise kept at filing was broken later, such as a lock that moved. A notice is filed.",
  changed: "True on the day of filing; the chain has moved since. Nothing is asked unless a move crosses wallet roles.",
  doesnt_add_up: "The filing's own numbers disagree with each other. No chain needed; the issuer is asked to explain.",
  cant_check: "Nothing public can settle it, so the ruling says so and says why. It never guesses.",
};
const SHOWN: Exclude<Verdict, "under_review">[] = ["holds", "differs", "breached", "changed", "doesnt_add_up", "cant_check"];

// What sets off the two verdicts that have no published example today. The rule codes and titles are the
// register's own (RULE_TITLES); nothing here is a ruling, and none of it comes from a case under review.
const TRIGGERS: Partial<Record<Verdict, { flow: [string, string, string]; text: string; rules: string[] }>> = {
  differs: {
    flow: ["The filing says a number or an address", "The chain or Coingecko shows another", "The gap is past the rule's tolerance"],
    text: "Tolerances are set per rule, down to an exact match for addresses. The ruling asks the issuer to explain; it never says why the gap exists.",
    rules: ["S-101", "S-102", "W-201", "W-205"],
  },
  doesnt_add_up: {
    flow: ["The filing gives a total and its parts", "The parts are summed, no chain needed", "They miss by more than 1 token or 0.001%"],
    text: "Only the filing's own figures are used. The issuer is asked to explain, and the ruling shows the recomputed sum next to the stated one.",
    rules: ["A-301", "A-302", "A-303", "W-204"],
  },
};

const AUDIENCES: { icon: IconName; who: string; asks: string; gets: string; href: string; link: string }[] = [
  { icon: "list", who: "Exchange listing teams", asks: "Is what this token's filing said at listing still true today?", gets: "A ruling for each claim the reader found, rechecked by the agent, with a notice when a ruling asks the issuer to explain.", href: "/register", link: "Browse the register" },
  { icon: "chart", who: "Funds and research desks", asks: "Where does the filing disagree with the chain, and by how much?", gets: "Every ruling as JSON with its exhibits: the call, the slot, the latency and a hash of the reply, so an analyst can rerun it.", href: "/docs#api", link: "Read the API" },
  { icon: "shield", who: "Token issuers", asks: "How do we show our filing is accurate?", gets: "A public, sealed record of the claims that hold, and a free reply to any notice. Countersigning a declared wallet is planned, not built.", href: "/pricing#issuer", link: "See the issuer plan" },
  { icon: "doc", who: "Reporters and researchers", asks: "Can I cite this without repeating an accusation?", gets: "Each finding has a permanent link, the evidence behind it and a seal. Notices ask for an explanation; they never allege intent.", href: "/notices", link: "Read the notices" },
];

export default async function Home() {
  const [w, facts, demo, cg, wallets, ev, hb, cards] = await Promise.all([heroWindow(), siteFacts(), demoFacts(), coingeckoDepth(), declaredWallets(), getEval(), getHeartbeat(), verdictCards()]);
  const f = w.featured;
  const cgRaw = await getStore().readJSON<{ at?: string; rows?: any[]; seal?: { id?: string } }>("public", "coingecko-discrepancies.json").catch(() => null);
  const cgFeed = { rows: (cgRaw?.rows ?? []) as import("@/components/home/CgStrip").CgRow[], at: cgRaw?.at ?? null, seal: cgRaw?.seal?.id ?? null };
  const p = f ? await pipelineFor(f.slug) : null;
  const awake: AwakeInfo | null = hb ? { at: hb.at ?? null, current: hb.current ?? null, lastHourly: hb.lastHourly ?? null, hourlyRunning: hb.hourlyRunning ?? null, nextHourly: hb.nextHourly ?? null } : null;
  const recall = Math.round((ev?.totals?.recall ?? 0) * 100);
  const contact = contactEmail();
  const struck = facts.rows.reduce((s, r) => s + (r.struck ?? 0), 0);
  const lat = demo.latency;
  const maxMs = Math.max(...cg.rows.map((r) => r.median ?? 0), 1);
  const sample = f ? { claimId: f.claimId, rule: f.rule, verdict: f.verdict, headline: f.headline, checkedAt: f.checkedAt, exhibits: `${f.exhibits} calls, each with slot, ms and sha256`, rulingHash: short(f.rulingHash, 10) } : null;
  const curl = `curl ${SITE_URL}/api/rulings/${f?.slug ?? "streamflow"}`;

  return (
    <>
      <Hero w={w} strip={<CgStrip rows={cgFeed.rows} total={cgFeed.rows.length} at={cgFeed.at} seal={cgFeed.seal} />} />

      {/* proof strip: real counts */}
      <section className="proof" aria-label="The register in numbers">
        <div className="wrap">
          <dl className="stats">
            <div className="stat">
              <dt>Solana token filings on the register, from the Blockworks framework</dt>
              <dd>{fmt(facts.ruled)}</dd>
            </div>
            <div className="stat">
              <dt>
                claims read: {fmt(facts.claims)} ruled, {fmt(struck)} struck by the guard before ruling
              </dt>
              <dd>{fmt(facts.claims + struck)}</dd>
            </div>
            <div className="stat">
              <dt>rulings sealed in one Merkle root on Solana devnet{facts.seal ? `, ${facts.seal.id}` : ""}</dt>
              <dd>{fmt(facts.seal?.count ?? 0)}</dd>
            </div>
            <div className="stat">
              <dt>runs start at :05 UTC{awake?.lastHourly?.ms ? `; the last full pass took ${Math.max(1, Math.round(awake.lastHourly.ms / 60000))} min` : ""}, with declared wallets watched in between</dt>
              <dd>1 h</dd>
            </div>
          </dl>
          <div className="sources">
            <p className="sources-l">
              Data provided by <a href={CG_API}>Coingecko</a>. On-chain data provided by <a href={GT_SITE}>GeckoTerminal</a>. Every call is kept as an exhibit.
            </p>
            <ul className="marks" aria-label="Sources">
              <li>
                <a href={CG_API}>Coingecko</a>
              </li>
              <li>
                <a href={GT_SITE}>GeckoTerminal</a>
              </li>
              <li>
                <a href="https://solana.com">Solana mainnet</a>
              </li>
              <li>
                <a href="https://explorer.solana.com/?cluster=devnet">Solana devnet</a>
              </li>
              <li>
                <a href="https://blockworks.com/token-transparency">Blockworks</a>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className="statement" aria-label="What Sworn adds">
        <div className="wrap">
          <p className="h-section">
            <span className="hi">The publisher checks that every question has an answer. Sworn checks the answers.</span> One ruling per claim it finds, the evidence behind it, and a seal on Solana devnet that anyone can recompute.
          </p>
        </div>
      </section>

      {f ? <Journey f={f} seal={w.seal} /> : null}

      {f ? (
        <AgentFeature
          issuer={f.issuer}
          model={f.model}
          p={p}
          sealId={w.seal?.id ?? null}
          sealCount={w.seal?.count ?? 0}
          sealTx={w.seal?.tx ?? ""}
          sealRoot={w.seal?.root ?? ""}
          latency={lat?.seal ? { runs: lat.runs ?? lat.seal.n, detect: lat.detect, notice: lat.notice, seal: lat.seal, cureDetect: lat.cureDetect } : null}
          run={demo.runs[0] ?? null}
          nextDaily={hb?.nextDaily ?? null}
          lastHourly={w.lastHourly}
          wallets={wallets}
        />
      ) : null}

      {/* live breach demo */}
      <section className="sec" id="live" aria-labelledby="live-h">
        <div className="wrap live-grid">
          <div className="live-copy">
            <h2 className="h-section" id="live-h">
              Break a lock and watch it get caught
            </h2>
            <p className="lede">
              Sworn keeps its own labelled token on Solana devnet, with a filing that locks the team wallet until 2027. Press the button and the agent moves {fmt(STAGE_AMOUNT)} tokens out. The watcher sees it, W-202 rules it Breached, a notice is filed and sealed, and two minutes later the tokens go back.
            </p>
            <p className="fine">Devnet only, with Sworn&apos;s own keys; you sign nothing. The token has no market and never counts on the register. One staging every 10 minutes, five a day from one address.</p>
            {lat?.seal ? (
              <p className="fine">
                Over {lat.runs} measured runs: seen in {(lat.detect.median / 1000).toFixed(2)} s, notice filed in {(lat.notice.median / 1000).toFixed(1)} s and sealed in {(lat.seal.median / 1000).toFixed(1)} s (medians, from the breach&apos;s confirmation).
              </p>
            ) : null}
            <Link className="tlink" href="/demo">
              How the demonstration works <I name="arrow" />
            </Link>
          </div>
          <BreachDemo initial={demo.runs} amount={fmt(STAGE_AMOUNT)} medianMs={lat?.seal?.median} />
        </div>
      </section>

      {/* the six verdicts with real examples */}
      <section className="sec" id="verdicts" aria-labelledby="ver-h">
        <div className="wrap">
          <div className="sec-head">
            <h2 className="h-section" id="ver-h">
              How a ruling is decided
            </h2>
            <p className="lede">Each claim gets exactly one of six verdicts from a fixed, versioned rule. The model only reads the filing; code decides every ruling. Each card with a quote is a real published ruling; a card with none shows what would trigger that verdict.</p>
          </div>
          <div className="vgrid">
            {SHOWN.map((v) => {
              const x = cards[v];
              const n = facts.counts[v] ?? 0;
              const body = (
                <>
                  <div className="vcard-h">
                    <Pill v={v} lg />
                    <span className="n">{x?.demo ? "demonstration" : x ? `${fmt(n)} on the register` : "none published yet"}</span>
                  </div>
                  <div className="vcard-b">
                    <p className="def">{MEANS[v]}</p>
                    {x ? (
                      <div className="ex">
                        {x.rule === "C-102" ? <span className="dc-note">Sworn&apos;s check on Coingecko data: {x.quote}</span> : <q>{x.quote}</q>}
                        <span className="hl" style={{ "--c": V[v].c } as CSSProperties}>
                          <I name={v === "holds" ? "check" : v === "cant_check" ? "clock" : "spark"} />
                          {x.headline}
                        </span>
                      </div>
                    ) : (
                      <div className="trig">
                        <div className="trig-k">What triggers it</div>
                        <ol className="trig-flow">
                          {(TRIGGERS[v]?.flow ?? []).map((t) => (
                            <li key={t}>{t}</li>
                          ))}
                        </ol>
                        <p className="trig-p">{TRIGGERS[v]?.text}</p>
                        <ul className="trig-rules" aria-label="Rules that can give this verdict">
                          {(TRIGGERS[v]?.rules ?? []).map((c) => (
                            <li key={c}>
                              <span className="chip">{c}</span>
                              {RULE_TITLES[c]}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                  <div className="vcard-f">
                    {x ? (
                      <>
                        <span className="who">
                          <Tile ticker={x.ticker} size="sm" />
                          {x.issuer} {x.sect}
                        </span>
                        <span className="chip">{x.rule}</span>
                      </>
                    ) : (
                      <span className="who">
                        <Link className="ln" href="/docs#verifiers">
                          Every rule and its tolerance
                        </Link>
                      </span>
                    )}
                  </div>
                </>
              );
              return x ? (
                <Link key={v} className="vcard" href={x.href} aria-label={`${V[v].n}: ${x.issuer} ${x.sect}, ${x.headline}`}>
                  {body}
                </Link>
              ) : (
                <div key={v} className="vcard">
                  {body}
                </div>
              );
            })}
          </div>
          <p className="sec-note">
            {HOW_IT_WORKS} On a hand-labelled set it found {recall}% of {ev?.totals?.labelled ?? 0} claims; a claim it misses is never ruled, which is a gap in coverage, not a wrong ruling. A claim held for a hand-check is shown only as a count until a person has checked it.{" "}
            <Link className="ln" href="/docs#verdicts">
              How each verdict is defined
            </Link>
          </p>
          <p className="sec-note">
            Building an agent? Ask Sworn before a swap: <Link className="ln" href="/docs#api-check">/api/check/{"{mint}"}</Link> or the <Link className="ln" href="/docs#api-mcp">MCP endpoint</Link>, read-only and open to any origin.
          </p>
        </div>
      </section>

      {/* Coingecko depth */}
      <section className="sec" id="coingecko" aria-labelledby="cg-h">
        <div className="wrap">
          <div className="sec-head stack">
            <h2 className="h-section" id="cg-h">
              Built on Coingecko, call by call
            </h2>
            <p className="lede">The agent calls {cg.rows.length} Coingecko endpoints, from one price call for the whole register to wallet transfers walked month by month. Every call is logged with its status, time and a hash of the reply.</p>
          </div>
          <div className="panel cgd">
            <div className="panel-bar">
              <span className="lg" aria-hidden="true">
                <I name="gecko" />
              </span>
              <strong>Coingecko Pro API</strong>
              <span className="muted">and GeckoTerminal on-chain</span>
              <span className="r">from the agent log, {cg.days} day{cg.days === 1 ? "" : "s"}</span>
            </div>
            <div role="table" aria-label="Coingecko endpoints the agent called">
              <div className="ep th" role="row">
                <span role="columnheader">Endpoint</span>
                <span role="columnheader" className="job">
                  What it decides
                </span>
                <span role="columnheader" className="n">
                  Calls
                </span>
                <span role="columnheader" className="n cached">
                  Cached
                </span>
                <span role="columnheader" className="n">
                  Median
                </span>
              </div>
              {cg.rows.map((r) => (
                <div className="ep" role="row" key={r.endpoint}>
                  <span role="cell" className="path">
                    {r.endpoint}
                  </span>
                  <span role="cell" className="job">
                    {r.what ?? ""}
                  </span>
                  <span role="cell" className="n">
                    {fmt(r.calls)}
                  </span>
                  <span role="cell" className="n cached">
                    {fmt(r.cached)}
                  </span>
                  <span role="cell" className="lt">
                    <i aria-hidden="true">
                      <b style={{ "--w": `${((r.median ?? 0) / maxMs) * 100}%` } as CSSProperties} />
                    </i>
                    {r.median != null ? `${fmt(r.median)} ms` : "cached"}
                  </span>
                </div>
              ))}
            </div>
            <div className="cgd-foot">
              <div>
                <b>{fmt(cg.calls)}</b>
                <span>Coingecko calls made</span>
              </div>
              <div>
                <b>{fmt(cg.cached)}</b>
                <span>answered from the agent&apos;s cache</span>
              </div>
              <div>
                <b>{fmt(cg.credits)}</b>
                <span>credits counted in the log</span>
              </div>
              <div>
                <b>{fmt(cg.rpcCalls)}</b>
                <span>Solana mainnet RPC calls{cg.rpcMedian != null ? `, ${fmt(cg.rpcMedian)} ms median` : ""}</span>
              </div>
            </div>
          </div>
          <div className="cgd-after">
            <Attribution />
            <Link className="tlink" href="/docs#sources">
              Every endpoint, in the docs <I name="arrow" />
            </Link>
          </div>
        </div>
      </section>

      {/* verify it yourself */}
      {w.seal ? (
        <section className="sec" id="verify" aria-labelledby="vf-h">
          <div className="wrap">
            <div className="sec-head center">
              <h2 className="h-section" id="vf-h">
                Verify it yourself
              </h2>
              <p className="lede">A changed ruling can be detected against an earlier seal. You don&apos;t need to trust Sworn&apos;s servers to check one: your browser can recompute it.</p>
            </div>
            <div className="verify-grid">
              <ol className="howv">
                <li>
                  <span className="ic" aria-hidden="true">
                    <I name="hash" />
                  </span>
                  <span>
                    <b>Each ruling is hashed</b>
                    <span>The verdict, the wording and the evidence it rests on, in a canonical form. Prices and slots are left out, so a re-check that finds the same thing keeps the same hash.</span>
                  </span>
                </li>
                <li>
                  <span className="ic" aria-hidden="true">
                    <I name="layers" />
                  </span>
                  <span>
                    <b>The hashes form one Merkle tree</b>
                    <span>
                      {fmt(w.seal.count)} rulings, one root. A ruling&apos;s proof is the short path of sibling hashes from its leaf to that root.
                    </span>
                  </span>
                </li>
                <li>
                  <span className="ic" aria-hidden="true">
                    <I name="seal" />
                  </span>
                  <span>
                    <b>The root goes into a memo on Solana devnet</b>
                    <span>It shows the root existed at that slot. It is devnet, written with Sworn&apos;s key, so keep the rulings you rely on to compare later.</span>
                  </span>
                </li>
              </ol>
              <div className="panel vfp">
                <div className="panel-bar">
                  <I name="seal" />
                  <strong>Seal {w.seal.id}</strong>
                  <span className="r">{new Date(w.seal.at).toISOString().slice(0, 16).replace("T", " ")} UTC</span>
                </div>
                <div className="vf-body">
                  <dl className="kv">
                    <dt>Merkle root</dt>
                    <dd className="mono">{short(w.seal.root, 14)}</dd>
                    <dt>Covers</dt>
                    <dd>{fmt(w.seal.count)} rulings</dd>
                    <dt>Devnet memo</dt>
                    <dd>
                      <a className="ln mono" href={explorerTx(w.seal.tx, w.seal.cluster)}>
                        {short(w.seal.tx, 10)}
                      </a>
                    </dd>
                    {f ? (
                      <>
                        <dt>Ruling</dt>
                        <dd>
                          {f.issuer} {f.sect}, {f.claimId}
                        </dd>
                      </>
                    ) : null}
                  </dl>
                  {f?.proof ? (
                    <div>
                      <div className="props-h">
                        Proof for {f.claimId}: leaf {fmt(f.proof.index)}, {f.proof.steps.length} steps
                      </div>
                      <ol className="vf-proof">
                        <li>
                          <span className="side">Leaf</span>
                          <span className="mono">{f.rulingHash}</span>
                        </li>
                        {f.proof.steps.map((s, i) => (
                          <li key={i}>
                            <span className="side">{s.side === "left" ? "Left" : "Right"}</span>
                            <span className="mono">{s.hash}</span>
                          </li>
                        ))}
                        <li className="root">
                          <span className="side">Root</span>
                          <span className="mono">{w.seal.root}</span>
                        </li>
                      </ol>
                    </div>
                  ) : null}
                </div>
                {f ? (
                  <div className="vf-run">
                    <VerifySeal slug={f.slug} label={`Verify ${f.issuer} in browser`} sealId={w.seal?.id ?? null} />
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* who it's for */}
      <section className="sec" id="who" aria-labelledby="who-h">
        <div className="wrap">
          <div className="sec-head">
            <h2 className="h-section" id="who-h">
              Who reads the register
            </h2>
            <p className="lede">A filing is checked for completeness by its publisher, not for truth. These are the people who need the second check.</p>
          </div>
          <div className="who-grid">
            {AUDIENCES.map((a) => (
              <article key={a.who}>
                <h3>
                  <I name={a.icon} />
                  {a.who}
                </h3>
                <p className="q">&ldquo;{a.asks}&rdquo;</p>
                <p>{a.gets}</p>
                <Link className="tlink" href={a.href}>
                  {a.link} <I name="arrow" />
                </Link>
              </article>
            ))}
          </div>
          <figure className="quote-band">
            <I name="doc" />
            <div>
              <blockquote>&ldquo;Blockworks reviews completeness only and does not verify or warrant the accuracy of individual answers.&rdquo;</blockquote>
              <p>From the footer of the filings on the Blockworks Token Transparency register. Sworn is not affiliated with Blockworks.</p>
            </div>
          </figure>
        </div>
      </section>

      {/* pricing */}
      <section className="sec" id="pricing" aria-labelledby="price-h">
        <div className="wrap">
          <div className="sec-head stack">
            <h2 className="h-section" id="price-h">
              Free to read. Paid tools later.
            </h2>
            <p className="lede">The register, the API and every seal are free. The paid plans are planned and not on sale. No fee can hide, soften or delay a notice, and an issuer&apos;s reply is always free.</p>
          </div>
          <div className="tiers">
            {TIERS.map((t) => (
              <article key={t.id} className={`tier${t.state === "Live" ? " live" : ""}`} id={`tier-${t.id}`}>
                <div className="tier-h">
                  <h3>{t.tier}</h3>
                  <span className="state">
                    <i className="d" style={{ "--c": t.state === "Live" ? "var(--v-holds)" : "var(--v-cant)" } as CSSProperties} aria-hidden="true" />
                    {t.state}
                  </span>
                </div>
                <p className="who">{t.who}</p>
                <div className="price">
                  {t.price}
                  {t.per ? <small>{t.per}</small> : null}
                </div>
                <ul>
                  {t.job.map((j) => (
                    <li key={j}>
                      <I name="check" />
                      {j}
                    </li>
                  ))}
                </ul>
                <Link className={`btn btn-sm ${t.state === "Live" ? "btn-primary" : "btn-ghost"}`} href={t.cta.href}>
                  {t.cta.label}
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* docs teaser */}
      <section className="sec" id="docs" aria-labelledby="docs-h">
        <div className="wrap">
          <div className="sec-head">
            <h2 className="h-section" id="docs-h">
              Every rule is written down
            </h2>
            <p className="lede">The docs hold the rules of the register, each verifier with its tolerance, the data sources, the limits, the extraction eval and an API you can call from your terminal.</p>
          </div>
          <div className="docs-grid">
            <ul className="doc-links">
              {(
                [
                  ["/docs#rules", "book", "The rules of the register", "How a ruling is worded, sealed and withdrawn"],
                  ["/docs#verifiers", "gavel", "Verifiers", "What each check reads, and its tolerance"],
                  ["/docs#sources", "gecko", "Data sources", `${fmt(cg.calls)} Coingecko calls and ${fmt(cg.rpcCalls)} Solana calls so far`],
                  ["/docs#api", "code", "API reference", "Plain JSON, no key, with hashes you can check"],
                ] as [string, IconName, string, string][]
              ).map(([href, icon, h, s]) => (
                <li key={href}>
                  <Link href={href}>
                    <span className="ic" aria-hidden="true">
                      <I name={icon} />
                    </span>
                    <span>
                      <b>{h}</b>
                      <span>{s}</span>
                    </span>
                    <I name="arrow" />
                  </Link>
                </li>
              ))}
            </ul>
            <div className="code">
              <div className="code-bar">
                <span>One real ruling, as the API returns it</span>
                <span className="r">
                  <Copy text={curl} label="Copy curl" />
                </span>
              </div>
              <pre tabIndex={0}>
                <span className="c-p">$ </span>
                <span className="c-k">{curl}</span>
                {"\n\n"}
                {sample ? JSON.stringify(sample, null, 2) : "{}"}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="sec" id="faq" aria-labelledby="faq-h">
        <div className="wrap faq-grid">
          <div>
            <h2 className="h-section" id="faq-h">
              Questions
            </h2>
            <p className="lede">
              Anything else is in the{" "}
              <Link className="ln" href="/docs">
                docs
              </Link>{" "}
              or on the{" "}
              <Link className="ln" href="/about">
                about page
              </Link>
              .
            </p>
          </div>
          <div className="faq">
            {[
              ["What is a Token Transparency filing?", "A standard set of questions about a token, answered in public: supply, allocations, vesting, the wallets that hold unissued tokens, market-maker deals. The Blockworks register publishes them and checks that every question has an answer. It does not check that the answers are true."],
              ["Does a Differs ruling mean the issuer lied?", "No. It means the filing says one thing and the chain shows another, and nobody has explained why yet. There is often a good reason, such as tokens moved to a wallet the filing doesn't name. The notice asks for that explanation."],
              [
                "Where do the numbers come from?",
                `From the Coingecko API (prices, supply, wallet balances and transfers, and on-chain token and holder data through GeckoTerminal) and from Solana mainnet RPC (mint accounts, balances, transaction history). The agent has made ${fmt(cg.calls)} Coingecko calls and ${fmt(cg.rpcCalls)} Solana calls so far, and every call that backs a ruling is kept as an exhibit.`,
              ],
              ["What does the language model decide?", "Nothing. It reads the filing and lists claims with their exact quotes. Code then throws out any claim whose words or numbers are not in the filing, and fixed rules make every ruling. The model never sees Coingecko or the chain."],
              ["Does Sworn check every claim in a filing?", `No. It checks the claims its reader finds. On a hand-labelled set the reader found ${recall}% of them; the misses are published in the docs. A claim it misses is a gap in coverage, never a ruling.`],
              ["How do I know a ruling wasn't changed later?", "Each ruling is hashed, and the hashes are sealed under one Merkle root written to a memo on Solana devnet. A changed ruling would no longer match the earlier seal, so anyone who kept the earlier rulings can detect the change. Your browser can recompute the root and read the memo."],
              [
                "When is a notice filed, and can an issuer reply?",
                `A notice is filed when a ruling asks the issuer for an explanation: a claim that differs, doesn't add up or was breached, or a change since filing that crosses wallet roles. A change with nothing asked files no notice. Each notice is checked by hand and published 48 hours after the issuer is told. Replying is free, through GitHub issues${contact ? " or by email" : ""}, and a reply is published next to the notice.`,
              ],
              ["How often are filings checked?", `Hourly runs start at five past each hour and re-rule the filings against the chain; over public RPC one run can take longer than the hour, so each ruling shows when it was made. A watcher reads the declared wallets between runs and re-rules a claim when its wallet moves. Once a day the clerk looks for new Solana filings. ${hourlyLine(awake)}`.trim()],
              ["Is it free?", "Yes. Every ruling, notice, seal and the API are free. The paid plans are planned and not on sale."],
            ].map(([q, a], i) => (
              <details key={q} open={i === 0}>
                <summary>
                  {q}
                  <I name="down" />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="closing" aria-labelledby="close-h">
        <div className="wrap">
          <h2 className="h-section" id="close-h">
            Read the register before you list the token
          </h2>
          <p className="lede">
            {fmt(facts.ruled)} Solana filings, {fmt(facts.claims)} rulings, every one with its evidence and a seal.
          </p>
          <div className="cta">
            <Link className="btn btn-primary" href="/register">
              Open the register
            </Link>
            <Link className="btn btn-ghost" href="/docs">
              Read the docs
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
