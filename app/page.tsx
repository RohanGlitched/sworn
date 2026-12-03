import Link from "next/link";
import { HeroSheet } from "@/components/home/HeroSheet";
import { Docket } from "@/components/Docket";
import { heroCase, heroData } from "@/app/_lib/hero";
import { Chapter } from "@/components/home/Chapter";
import { Bench } from "@/components/bench/Bench";
import { Stamp } from "@/components/Stamp";
import { Strip, Legend } from "@/components/Strip";
import { Attribution } from "@/components/Attribution";
import { DemoLive } from "@/components/DemoLive";
import { Transcript } from "@/components/home/Transcript";
import { Awake } from "@/components/Awake";
import { hourlyLine, type AwakeInfo } from "@/lib/view/hourly";
import { getStore } from "@/lib/core/store";
import { FeeSchedule } from "@/components/FeeSchedule";
import { benchFiling, chapterData, noticeKindWord, rowTally, sheetFrom, siteFacts, siteOrigin, verdictExamples } from "@/app/_lib/site";
import { getEval, getFiling, getHeartbeat } from "@/lib/server/data";
import { filingView } from "@/lib/server/view";
import { callStats, lastEntryOf } from "@/lib/server/stats";
import { fmtDate, fmtDateTimeUtc, fmtInt, fmtTimeUtc } from "@/lib/core/numbers";
import { ago, explorerTx, short } from "@/lib/view/ui";
import type { Verdict } from "@/lib/core/types";
import { contactEmail } from "@/lib/core/notices";

// Static, rebuilt at most every two minutes from the published files: no page render per visitor.
export const revalidate = 120;

const PIPE: { actor: "clerk" | "reader" | "guard" | "examiner" | "crier" | "notary"; who: string; does: string; plain: string }[] = [
  { actor: "clerk", who: "Clerk", plain: "Collects the filing", does: "Finds every Solana filing on the Blockworks Token Transparency register and stores each version exactly as written." },
  { actor: "reader", who: "Reader", plain: "Lists what it claims", does: "A language model reads the filing and lists the claims that can be checked, each with the exact words it came from." },
  { actor: "guard", who: "Guard", plain: "Throws out anything made up", does: "Code drops any claim whose quote, number, date or address is not in the filing. The model cannot add a fact." },
  { actor: "examiner", who: "Examiner", plain: "Checks each claim", does: "Fixed rules test each claim against Coingecko and Solana mainnet. Every call is kept as an exhibit." },
  { actor: "crier", who: "Crier", plain: "Asks for an explanation", does: "Files a notice when a ruling asks the issuer to explain, worded as a request, not a charge. It stays under review until a person has checked it and the issuer has had 48 hours' notice." },
  { actor: "notary", who: "Notary", plain: "Seals the rulings", does: "Hashes every ruling and writes the Merkle root to a memo on Solana devnet, so a changed ruling can be detected against an earlier seal." },
];

const MEANS: Record<string, { word: string; plain: string }> = {
  holds: { word: "Holds", plain: "The chain or Coingecko shows what the filing says, within the tolerance the rule states. A check that the mint is the token's own counts here too." },
  differs: { word: "Differs", plain: "The chain shows something else. The ruling asks the issuer to explain, and a notice is filed." },
  doesnt_add_up: { word: "Doesn't add up", plain: "The filing's own numbers disagree with each other. No chain needed. The ruling asks the issuer to explain." },
  changed: { word: "Changed since filing", plain: "It was true on the day of filing. The chain has moved since. Nothing is asked, unless the move crosses wallet roles or a dated commitment has passed." },
  cant_check: { word: "Can't check", plain: "Nothing public can settle it, so the ruling says so and says why. It never guesses." },
  under_review: { word: "Under review", plain: "A ruling that asks for an explanation, held back while a person checks it by hand. Its verdict and wording are published 48 hours after the issuer is told." },
};
const SHOWN: Verdict[] = ["holds", "differs", "doesnt_add_up", "changed", "cant_check", "under_review"];

const AUDIENCES = [
  {
    id: "listing",
    who: "Exchange listing teams",
    asks: "Is what this token's filing said at listing still true today?",
    gets: "A ruling for each claim the reader found in the filing, rechecked by the worker, with a notice when a ruling asks the issuer to explain.",
    link: { href: "/register", label: "Browse the register" },
  },
  {
    id: "funds",
    who: "Funds and research desks",
    asks: "Where does the filing disagree with the chain, and by how much?",
    gets: "Every ruling as JSON with its exhibits: the call, the slot, the latency and a hash of the reply, so an analyst can rerun it.",
    link: { href: "/docs#api", label: "Read the API" },
  },
  {
    id: "issuers",
    who: "Token issuers",
    asks: "How do we show our filing is accurate?",
    gets: "Today: a public, sealed record of the claims that hold, and a free reply to any notice. Planned, not built yet: countersigning a declared wallet on chain to earn a verified badge.",
    link: { href: "/pricing#issuer", label: "See the issuer plan" },
  },
  {
    id: "media",
    who: "Reporters and researchers",
    asks: "Can I cite this without repeating an accusation?",
    gets: "Each finding has a permanent link, the evidence behind it and a seal. Notices say what differs and ask for an explanation; they never allege intent.",
    link: { href: "/notices", label: "Read the notices" },
  },
];

export default async function Home() {
  // the case the hero and the chapter replay: never one with a ruling or notice under review (app/_lib/hero.ts)
  const kase = await heroCase();
  const slug = kase?.slug ?? "";
  const [facts, caseFiling, view, chapter, bench, examples, ev, hb, stats, origin, hero] = await Promise.all([
    siteFacts(),
    kase ? getFiling(slug) : null,
    kase ? filingView(slug, { mode: "excerpt" }) : null,
    kase ? chapterData(slug, kase.chapter) : null,
    kase ? benchFiling(slug) : null,
    verdictExamples(),
    getEval(),
    getHeartbeat(),
    callStats(),
    siteOrigin(),
    heroData(kase),
  ]);
  const rawLatency = await getStore().readJSON<any>("public", "demo/latency.json").catch(() => null);
  // the worker's machine name is not published
  const latency = rawLatency?.host ? { ...rawLatency, host: "worker" } : rawLatency;
  const awake: AwakeInfo | null = hb ? { at: hb.at ?? null, current: hb.current ?? null, lastHourly: hb.lastHourly ?? null, hourlyRunning: hb.hourlyRunning ?? null, nextHourly: hb.nextHourly ?? null } : null;
  const steps = await Promise.all(PIPE.map(async (s) => ({ ...s, last: await lastEntryOf(s.actor) })));

  const blocks = caseFiling?.blocks ?? [];
  const addr = chapter?.address;
  const foot = blocks.find((b) => /reviews completeness only/i.test(b.text))?.text;
  const s11 = chapter ? sheetFrom(blocks, [chapter.section], addr) : [];
  const s11h = s11.find((b) => b.kind === "h");
  const s11t = s11.find((b) => b.kind === "table");
  const table = s11t ? { ...s11t, title: s11h?.text } : null;
  const letter = chapter && view ? view.letters[chapter.claimId] ?? "A" : "A";

  const findingsByRow = (r: (typeof facts.rows)[number]) => (r.counts ? r.counts.differs + r.counts.breached + r.counts.doesnt_add_up + r.counts.changed + (r.counts.under_review ?? 0) : 0);
  const topRows = [...facts.rows].filter((r) => r.counts).sort((a, b) => findingsByRow(b) - findingsByRow(a) || b.claims - a.claims).slice(0, 6);
  const cg = stats.rows.filter((r) => r.kind === "coingecko");
  const rpc = stats.rows.filter((r) => r.kind === "solana-rpc");
  const cgCalls = cg.reduce((s, r) => s + r.calls, 0);
  const rpcCalls = rpc.reduce((s, r) => s + r.calls, 0);
  const sample = kase ? caseFiling?.rulings?.rulings.find((r) => r.claimId === kase.chapter) : null;
  const recall = Math.round((ev?.totals?.recall ?? 0) * 100);
  const review = facts.counts.under_review ?? 0;
  const contact = contactEmail();
  const open = facts.openNotices.length;

  return (
    <>
      {/* 1. Hero: the Jito filing rules itself, then the register's docket line, all in the first screen */}
      <section className="hero" aria-labelledby="h1">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <h1 id="h1">Tokens publish disclosure filings. Sworn checks them against the chain.</h1>
            <p className="lede hero-sub">
              <span className="hs-more">Sworn reads each Token Transparency filing, whether the issuer wrote it or Blockworks prepared it from public sources, checks the claims its reader finds against Coingecko and Solana, and files a public ruling with the evidence attached. </span>
              <span className="hs-less">Sworn checks each token&apos;s disclosure filing against Coingecko and Solana and files a public ruling with the evidence. </span>
              Where a claim differs, it asks the issuer to explain.
            </p>
            <div className="actions hero-actions">
              <Link className="btn btn-paper" href="/register">
                Open the register
              </Link>
              <a className="btn" href="#chapter">
                Watch one claim get checked
              </a>
            </div>
            {hero ? (
              <p className="hero-replay small soft">
                The sheet replays {hero.passages.length} of the {hero.issuer} rulings from the {fmtTimeUtc(hero.ruledAt)} run on {fmtDate(hero.ruledAt)}. Each stamp opens its exhibits.
              </p>
            ) : null}
          </div>
          <div className="hero-sheet">{hero ? <HeroSheet d={hero} /> : null}</div>
        </div>
        <div className="wrap">
          <Docket
            className="hero-docket"
            head={<>The register at {fmtTimeUtc(facts.at).replace(/:\d\d UTC$/, " UTC")}, {fmtDate(facts.at)}</>}
            items={[
              { n: fmtInt(facts.ruled), label: "Solana filings ruled", href: "/register" },
              { n: fmtInt(facts.claims), label: "claims checked" },
              { n: fmtInt(facts.counts.holds), label: "hold" },
              ...(facts.explain ? [{ n: fmtInt(facts.explain), label: facts.explain === 1 ? "asks for an explanation" : "ask for an explanation", tone: "find" as const }] : []),
              ...(facts.counts.changed ? [{ n: fmtInt(facts.counts.changed), label: "changed since filing" }] : []),
              { n: fmtInt(open), label: open === 1 ? `open notice${review ? ", under review" : ""}` : `open notices${review && review >= open ? ", all under review" : review ? `, ${review} under review` : ""}`, href: "/notices" },
            ]}
            foot={
              <>
                <p className="tiny soft">
                  {facts.seal?.tx ? (
                    <>
                      Latest seal {facts.seal.id}, {fmtInt(facts.seal.count)} rulings, <a href={explorerTx(facts.seal.tx, facts.seal.cluster)} title={explorerTx(facts.seal.tx, facts.seal.cluster)}>memo on Solana {facts.seal.cluster}</a>.{" "}
                    </>
                  ) : (
                    "Not sealed yet."
                  )}
                </p>
                <Awake initial={awake} />
                <Attribution />
              </>
            }
          />
        </div>
      </section>

      {/* 3. The pinned chapter */}
      {chapter ? <Chapter d={chapter} letter={letter} table={table} /> : null}

      {/* 4. How a ruling is made */}
      <section className="sec" id="how" aria-labelledby="how-h">
        <div className="wrap">
          <div className="sec-head">
            <h2 id="how-h">How a ruling is made</h2>
            <p className="lede">Six jobs handle every filing, in order. Each one writes what it did, and why, to a public log; the initials below open the latest entry.</p>
          </div>
          <div className="slip paper" role="list" aria-label="Routing slip: the six jobs, in order">
            <p className="slip-head">
              <b>Routing slip</b>
              <span className="small">Each job initials the filing when its part is done. The model only reads; code decides every ruling.</span>
            </p>
            <div className="slip-boxes">
              {steps.map((s, i) => (
                <div key={s.actor} role="listitem" className={`slip-box${s.actor === "reader" ? " is-model" : ""}`}>
                  <p className="slip-to">
                    <span className="slip-n">{i + 1}</span> {s.who}
                  </p>
                  <p className="slip-plain">{s.plain}</p>
                  <p className="slip-does small">{s.does}</p>
                  {s.last ? (
                    <Link className="slip-init" href={`/agent/${s.last.day}/${s.actor}#e-${s.last.idx}`} aria-label={`${s.who}: last entry ${ago(s.last.e.at)}, open it in the log`}>
                      <span className="slip-mark" aria-hidden="true">
                        {s.who.slice(0, 2)}
                      </span>
                      <span className="small">{ago(s.last.e.at)}</span>
                    </Link>
                  ) : (
                    <span className="slip-init is-empty small">Not yet run</span>
                  )}
                </div>
              ))}
            </div>
          </div>
          <p className="small soft pipe-note">
            The reader is the only model in the line. On the first run it found {recall}% of the {ev?.totals?.labelled ?? 0} claims we labelled by hand before it ran; a claim it misses is never ruled, so it is a gap in coverage, not a wrong ruling. <Link href="/docs#eval">How we measured that</Link>.
          </p>
        </div>
      </section>

      {/* 5. See it work: the instrument */}
      {bench ? (
        <section className="sec" id="bench" aria-labelledby="bench-h">
          <div className="wrap">
            <div className="sec-head">
              <h2 id="bench-h">See it work</h2>
              <p className="lede">
                This is the worker&apos;s recorded run on {bench.issuer}&apos;s filing. Each claim goes to the verifier that can test it, every call lands on the bus at the time it really took, and each ruling prints out as it is made. Use Check a token, at the top of the page, to put any filing on the bench.
              </p>
            </div>
          </div>
          <div className="wrap wrap-wide">
            <Bench initial={bench} />
          </div>
          <div className="wrap">
            <div className="bench-after">
              <Attribution />
              <Link className="textlink" href="/agent">
                Open the bench full screen, with the agent log
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {/* 5b. Live: stage a breach */}
      <section className="sec" id="live" aria-labelledby="live-h">
        <div className="wrap">
          <div className="live-grid">
            <div className="sec-head live-copy">
              <h2 id="live-h">Break a promise and watch it get caught</h2>
              <p className="lede">The bench above is a replay. This is live. Sworn keeps its own labelled token on Solana devnet with a filing that locks the team wallet. Press the button and the worker moves tokens out of that wallet, its watcher notices, a ruling turns to Breached, a notice is filed and sealed, and two minutes later the tokens go back.</p>
              <p className="small soft">Devnet only, Sworn&apos;s own keys, you sign nothing. The token has no market, and nothing here counts on the register. One staging every 10 minutes.</p>
              {latency?.detect && latency?.notice && latency?.seal ? (
                <p className="small">
                  Over {fmtInt(latency.runs)} measured runs the watcher saw the breach {(latency.detect.median / 1000).toFixed(2)} s after it confirmed (median), the notice was filed in {(latency.notice.median / 1000).toFixed(1)} s and the seal confirmed in {(latency.seal.median / 1000).toFixed(1)} s.
                </p>
              ) : null}
              <Link className="textlink" href="/demo">
                How the demonstration works
              </Link>
            </div>
            <DemoLive initialLatency={latency} />
          </div>
        </div>
      </section>

      {/* 6. The verdicts */}
      <section className="sec" id="verdicts" aria-labelledby="ver-h">
        <div className="wrap">
          <div className="sec-head">
            <h2 id="ver-h">The rulings a claim can get</h2>
            <p className="lede">Every ruled claim gets exactly one. Each example below is a real published ruling, with the filing&apos;s own words. Breached, for a promise broken after filing such as a lock that moved, is counted with Differs; the demonstration above stages one.</p>
          </div>
          <div className="verdicts paper">
            {SHOWN.map((v) => {
              const x = examples.find((e) => e.verdict === v);
              const n = facts.counts[v] + (v === "differs" ? facts.counts.breached : 0);
              return (
                <article key={v} className={`vd v-${v}`}>
                  <div className="vd-mark">
                    <Stamp verdict={v} id={x?.claimId ?? v} />
                    <p className="small vd-plain">{MEANS[v].plain}</p>
                    <p className="tiny faint">{fmtInt(n)} on the register</p>
                  </div>
                  {x ? (
                    <div className="vd-ex">
                      <p className="vd-who small">
                        {x.issuer} {x.ticker}, {x.sect || "claim"}
                      </p>
                      <blockquote className="serif vd-q">&ldquo;{x.quote}&rdquo;</blockquote>
                      <p className="vd-h">{x.headline}</p>
                      <Link className="textlink small" href={`/filings/${x.slug}#${x.claimId}`}>
                        Open the ruling and its {x.calls} exhibit{x.calls === 1 ? "" : "s"}
                      </Link>
                    </div>
                  ) : (
                    <div className="vd-ex vd-none">
                      <p className="small soft">
                        {v === "under_review"
                          ? `${fmtInt(n)} ${n === 1 ? "ruling is" : "rulings are"} held back today. Each shows only its notice number until the hand check is done.`
                          : review
                            ? `No published example today. Rulings like this ask the issuer to explain, so each is under review until a person has checked it and the issuer has had 48 hours' notice.`
                            : "No ruling on the register has this verdict today."}
                      </p>
                      {v === "under_review" ? (
                        <Link className="textlink small" href="/notices">
                          See the notices under review
                        </Link>
                      ) : null}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          <p className="tiny faint" style={{ marginTop: 14 }}>
            One count per verdict on every page. How each is defined, including the mint checks counted as Holds, is in <Link href="/docs#rule-3">rule 3 of the docs</Link>.
          </p>
        </div>
      </section>

      {/* 7. Register preview */}
      <section className="sec" id="register" aria-labelledby="reg-h">
        <div className="wrap">
          <div className="sec-head">
            <h2 id="reg-h">The register</h2>
            <p className="lede">
              {fmtInt(facts.ruled)} Solana filings, one mark per claim. {fmtInt(facts.ruled - facts.blockworks)} were written by the issuers themselves and {fmtInt(facts.blockworks)} by Blockworks from public sources; all are ruled the same way.
            </p>
          </div>
          <div className="reg-grid">
            <div className="reg-list paper">
              <ul>
                {topRows.map((r) => {
                  return (
                    <li key={r.meta.slug}>
                      <Link className="reg-row" href={`/filings/${r.meta.slug}`}>
                        <span className="reg-who">
                          <span className="reg-name">
                            {r.meta.issuer} <span className="faint">{r.meta.ticker}</span>
                          </span>
                          <span className="tiny soft">
                            Filed {fmtDate(r.meta.filedDate)}, {r.claims} claims
                          </span>
                        </span>
                        <span className="reg-strip">
                          <Strip marks={r.strip} />
                          <span className="tiny soft">{rowTally(r)}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <div className="reg-foot">
                <Legend />
                <Link className="textlink" href="/register">
                  All {fmtInt(facts.ruled)} filings
                </Link>
              </div>
            </div>
            <aside className="reg-notices" aria-labelledby="open-h">
              <h3 id="open-h">Open notices</h3>
              <p className="small soft">Each one asks an issuer to explain a claim. None is an accusation, and a reply is free.</p>
              <ol>
                {facts.openNotices.slice(0, 5).map((n) => (
                  <li key={n.id}>
                    <Link href={`/notices/${n.id}`} className="nt-row">
                      <span className="nt-top">
                        <span className="nt-id">{n.id}</span>
                        <span className={`nt-kind k-${n.underReview ? "review" : n.kind}`}>{noticeKindWord(n)}</span>
                      </span>
                      <span className="nt-who">{n.underReview || !n.section ? `${n.issuer} (${n.ticker}), under review` : `${n.issuer}, §${n.section}`}</span>
                      <span className="small soft">{n.underReview ? "Under review: published after a hand check and 48 hours' notice to the issuer." : n.finding ?? n.shows}</span>
                    </Link>
                  </li>
                ))}
              </ol>
              <p className="tiny faint">
                {facts.withdrawnNotices.length ? `${facts.withdrawnNotices.length} earlier notice${facts.withdrawnNotices.length === 1 ? " was" : "s were"} withdrawn, with the reason, and stay listed. ` : ""}
                <Link href="/notices">Every notice</Link>
              </p>
            </aside>
          </div>
        </div>
      </section>

      {/* 8. Who it's for */}
      <section className="sec" id="who" aria-labelledby="who-h">
        <div className="wrap">
          <div className="sec-head">
            <h2 id="who-h">Who reads the register</h2>
            <p className="lede">A filing is checked for completeness by its publisher, not for truth. These are the people who need the second check.</p>
          </div>
          <div className="who">
            {AUDIENCES.map((a, i) => (
              <article key={a.id} className={`who-row who-${a.id}${i > 1 ? " who-more" : ""}`}>
                <h3>{a.who}</h3>
                <p className="serif who-q">&ldquo;{a.asks}&rdquo;</p>
                <p className="small soft">{a.gets}</p>
                <Link className="textlink small" href={a.link.href}>
                  {a.link.label}
                </Link>
              </article>
            ))}
          </div>
          <details className="who-fold">
            <summary>Two more readers: issuers, and reporters</summary>
            <div className="who">
              {AUDIENCES.slice(2).map((a) => (
                <article key={a.id} className={`who-row who-${a.id}`}>
                  <h3>{a.who}</h3>
                  <p className="serif who-q">&ldquo;{a.asks}&rdquo;</p>
                  <p className="small soft">{a.gets}</p>
                  <Link className="textlink small" href={a.link.href}>
                    {a.link.label}
                  </Link>
                </article>
              ))}
            </div>
          </details>
          {foot && (
            <figure className="who-foot">
              <blockquote className="serif">&ldquo;Blockworks reviews completeness only and does not verify or warrant the accuracy of individual answers.&rdquo;</blockquote>
              <figcaption className="tiny soft">
                From the footer of {caseFiling?.meta.issuer}&apos;s filing of {fmtDate(caseFiling?.meta.filedDate)},{" "}
                <a className="tap" href={caseFiling?.meta.sourceUrl}>
                  blockworks.com
                </a>
                . The same line closes every filing on the register.
              </figcaption>
            </figure>
          )}
        </div>
      </section>

      {/* 9. Pricing */}
      <section className="sec" id="pricing" aria-labelledby="price-h">
        <div className="wrap">
          <div className="sec-head">
            <h2 id="price-h">Pricing</h2>
            <p className="lede">The register is public and free. The paid plans are planned and not on sale yet. <Link href="/pricing">What each plan would include</Link>.</p>
          </div>
          <FeeSchedule />
          <p className="small soft" style={{ marginTop: 18 }}>
            Agents will be able to pay $0.01 per signed ruling bundle over x402, with no key or account; that is planned too. No fee can hide, soften or delay a notice. <Link href="/about#independence">Independence policy</Link>.
          </p>
        </div>
      </section>

      {/* 10. Docs teaser */}
      <section className="sec" id="docs" aria-labelledby="docs-h">
        <div className="wrap split docs-tease">
          <div>
            <h2 id="docs-h">Every rule is written down</h2>
            <p className="lede">The docs hold the twelve rules of the register, the schedule of twenty verifiers with their tolerances, every Coingecko endpoint the agent calls, and an API reference you can try from your terminal.</p>
            <ul className="dt-links">
              <li>
                <Link href="/docs#rules">The rules of the register</Link>
                <span className="small soft">How a ruling is worded, sealed and withdrawn</span>
              </li>
              <li>
                <Link href="/docs#verifiers">The verifier schedule</Link>
                <span className="small soft">What each check reads, and its tolerance</span>
              </li>
              <li>
                <Link href="/docs#sources">Data sources</Link>
                <span className="small soft">
                  {fmtInt(cgCalls)} Coingecko calls and {fmtInt(rpcCalls)} Solana calls so far
                </span>
              </li>
              <li>
                <Link href="/docs#api">The API</Link>
                <span className="small soft">Plain JSON, no key, with hashes you can check</span>
              </li>
            </ul>
          </div>
          <div className="dt-code">
            <p className="tiny soft">One real ruling, as the API returns it</p>
            <pre className="code">
              <span className="c-cmd">
                curl {origin}/api/rulings/{slug || "jito"}
              </span>
              {"\n\n"}
              {sample
                ? JSON.stringify(
                    {
                      claimId: sample.claimId,
                      rule: sample.rule,
                      verdict: sample.verdict,
                      headline: sample.headline,
                      exhibits: `${sample.exhibits.length} calls, each with slot, ms and sha256`,
                      rulingHash: short(sample.rulingHash ?? "", 10),
                    },
                    null,
                    2,
                  )
                : "{}"}
            </pre>
          </div>
        </div>
      </section>

      {/* 11. FAQ */}
      <section className="sec" id="faq" aria-labelledby="faq-h">
        <div className="wrap">
          <div className="sec-head">
            <h2 id="faq-h">Questions put to Sworn</h2>
            <p className="lede">
              Answered on the record. Anything else is in the <Link href="/docs">docs</Link>, or on the <Link href="/about">about page</Link>.
            </p>
          </div>
          <Transcript
            items={[
              {
                q: "What is a Token Transparency filing?",
                a: "A standard set of questions about a token, answered in public: supply, allocations, vesting, the wallets that hold unissued tokens, market-maker deals. The Blockworks register publishes them and checks that every question has an answer. It does not check that the answers are true.",
              },
              {
                q: "Does a Differs ruling mean the issuer lied?",
                a: "No. It means the filing says one thing and the chain shows another, and nobody has explained why yet. There is often a good reason, such as tokens moved to a wallet the filing doesn't name. The notice asks for that explanation.",
              },
              {
                q: "Where do the numbers come from?",
                a: `From the Coingecko API (prices, supply, on-chain token and holder data through GeckoTerminal) and from Solana mainnet RPC (mint accounts, balances, transaction history). The agent has made ${fmtInt(cgCalls)} Coingecko calls and ${fmtInt(rpcCalls)} Solana calls so far, and every one that backs a ruling is kept as an exhibit.`,
              },
              {
                q: "What does the language model decide?",
                a: "Nothing. It reads the filing and lists claims with their exact quotes. Code then throws out any claim whose words or numbers are not in the filing, and fixed rules make every ruling. The model never sees Coingecko or the chain.",
              },
              {
                q: "How do I know a ruling wasn't changed later?",
                a: "Each ruling is hashed, and the hashes are sealed under one Merkle root written to a memo on Solana devnet. A changed ruling would no longer match the earlier seal, so anyone who kept the earlier rulings can detect the change. A filing's page can recompute the root in your browser and show you the memo.",
              },
              {
                q: "When is a notice filed, and can an issuer reply?",
                a: `A notice is filed when a ruling asks the issuer for an explanation: a claim that differs, doesn't add up or was breached, or a change since filing that crosses wallet roles or passes a dated commitment. A change with nothing asked files no notice. Each notice is checked by hand and published 48 hours after the issuer is told. Replying is free, through GitHub issues${contact ? " or by email" : ""}, and a reply is published next to the notice.`,
              },
              {
                q: "How often are filings checked?",
                a: `An hourly run starts at five past each hour; it re-rules the filings against the chain and seals what changed, and over public RPC one run can take longer than the hour, so each ruling shows when it was made. A watcher reads the declared wallets every 2 minutes and re-rules a claim when its wallet moves. Once a day the clerk looks for new Solana filings on the Blockworks register. ${hourlyLine(awake)}`.trim(),
              },
              { q: "Is it free?", a: "Yes. Every ruling, notice, seal and the API are free. The paid plans above are planned and not on sale." },
            ]}
          />
        </div>
      </section>

    </>
  );
}
