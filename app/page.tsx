import Link from "next/link";
import { HeroSheet } from "@/components/HeroSheet";
import { Stamp } from "@/components/Stamp";
import { Strip, Legend } from "@/components/Strip";
import { Attribution } from "@/components/Attribution";
import { FeeRows } from "@/components/FeeRows";
import { getEval, getHeartbeat, getNotices, getRegister, getTotals, getFiling } from "@/lib/server/data";
import { filingView, sealLite } from "@/lib/server/view";
import { HERO_CLAIMS } from "@/lib/server/live";
import { callStats, lastEntryOf } from "@/lib/server/stats";
import { fmtDate, fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import { ago, explorerTx, short } from "@/lib/view/ui";

export const dynamic = "force-dynamic";

const STEPS: { actor: "clerk" | "reader" | "guard" | "examiner" | "notary" | "crier"; who: string; does: string }[] = [
  { actor: "clerk", who: "Clerk", does: "Finds every Solana filing on the Blockworks Token Transparency register and stores each version as written." },
  { actor: "reader", who: "Reader", does: "A language model reads the filing and lists its checkable claims, each with the exact words it came from." },
  { actor: "guard", who: "Guard", does: "Code throws out any claim whose quote, number, date or address is not in the filing. The model can't add facts." },
  { actor: "examiner", who: "Examiner", does: "Fixed rules check each claim against Coingecko and Solana mainnet and keep every call as an exhibit." },
  { actor: "notary", who: "Notary", does: "Hashes every ruling, puts the Merkle root in a Solana memo, so no ruling can be changed quietly." },
  { actor: "crier", who: "Crier", does: "Files a notice for every claim that differs, doesn't add up or changed, with text ready to post." },
];

export default async function Home() {
  const [hero, seal, totals, reg, notices, ev, stats, hb] = await Promise.all([
    filingView("jito", { only: HERO_CLAIMS, mode: "excerpt" }),
    sealLite(),
    getTotals(),
    getRegister(),
    getNotices(),
    getEval(),
    callStats(),
    getHeartbeat(),
  ]);
  const steps = await Promise.all(STEPS.map(async (s) => ({ ...s, last: await lastEntryOf(s.actor) })));
  const jito = await getFiling("jito");
  const raydium = await getFiling("raydium");
  const find = (f: typeof jito, id: string) => ({ r: f?.rulings?.rulings.find((x) => x.claimId === id), c: f?.claims?.kept.find((x) => x.id === id), slug: f?.meta.slug ?? "" });
  const findings = [
    { ...find(jito, "withheld-claim"), who: "Jito, §11 Foundation wallet" },
    { ...find(raydium, "withheld-claim"), who: "Raydium, §15 seed investor vesting" },
    { ...find(jito, "jito-c08"), who: "Jito, §11 DAO treasury wallet" },
  ];
  const cg = stats.rows.filter((r) => r.kind === "coingecko");
  const rpc = stats.rows.filter((r) => r.kind === "solana-rpc");
  const ruled = reg.rows.filter((r) => r.counts);
  const openNotices = notices.filter((n) => !n.demo && n.status !== "withdrawn").length;
  const withdrawnNotices = notices.filter((n) => !n.demo && n.status === "withdrawn").length;
  const hbFresh = hb?.at && Date.now() - Date.parse(hb.at) < 5 * 60_000;

  return (
    <>
      {/* 1. Hero */}
      <section className="section" style={{ paddingTop: 48 }} aria-labelledby="h1">
        <div className="wrap">
          <h1 id="h1">Sworn checks what token issuers swear to.</h1>
          <p className="lede" style={{ marginTop: 10, marginBottom: 28 }}>
            Issuers publish Token Transparency Filings, and the publisher checks that every question has an answer. Sworn adds a check of the answers against the chain, claim by claim, with Coingecko and Solana mainnet, and keeps the evidence.
          </p>
          {hero ? (
            <HeroSheet
              doc={hero.doc}
              claims={hero.claims}
              stored={hero.rulings}
              letters={hero.letters}
              seal={seal}
              meta={{ issuer: hero.meta.issuer, ticker: hero.meta.ticker, filedDate: hero.meta.filedDate, framework: hero.meta.framework, ttfVersion: hero.meta.ttfVersion, slug: hero.meta.slug, totalClaims: hero.claims ? Object.keys(hero.claims).length : 0 }}
            />
          ) : (
            <div className="paper paper-pad">The Jito filing has not been ruled yet. The register will show it after the first run.</div>
          )}
          <div className="actions" style={{ marginTop: 28 }}>
            <Link href="/register" className="btn primary">
              Open the register
            </Link>
            <Link href="/filings/jito" className="btn">
              Read the full Jito ruling
            </Link>
          </div>
          <div style={{ marginTop: 12 }}>
            <Attribution />
          </div>
        </div>
      </section>

      {/* 2. What Blockworks checks and what it doesn't */}
      <section className="section" aria-labelledby="s2">
        <div className="wrap">
          <h2 id="s2">A filing is checked for completeness, not for truth</h2>
          <p className="lede">Every filing on the register ends with the same disclaimer. The gap it names is the one Sworn fills.</p>
          <div className="grid-2" style={{ marginTop: 24 }}>
            <div className="paper paper-pad">
              <h3>What the filing's publisher checks</h3>
              <p className="quotecard" style={{ marginTop: 12 }}>
                &ldquo;Blockworks reviews completeness only and does not verify or warrant the accuracy of individual answers.&rdquo;
              </p>
              <p className="quotecard src">
                Footer of the Jito filing of {fmtDate(jito?.meta.filedDate)}, <a href={jito?.meta.sourceUrl}>blockworks.com</a>. The same line closes every filing in the register.
              </p>
            </div>
            <div className="paper paper-pad">
              <h3>What Sworn checks</h3>
              <ul className="small" style={{ margin: "12px 0 0", paddingLeft: 18 }}>
                <li>Mint address, mint and freeze authority, against the mint account on Solana.</li>
                <li>Supply figures, against the chain and Coingecko.</li>
                <li>Every declared wallet: does it exist, what does it hold, when did it last move.</li>
                <li>Allocation tables and stated sums, by the filing's own numbers.</li>
                <li>Multisig thresholds, market-maker loans, buybacks and vesting, where the chain can show them.</li>
              </ul>
              <p className="small soft" style={{ marginTop: 12 }}>
                Where nothing public can settle a claim, the ruling says <strong>Can&apos;t check</strong> and why. It never guesses.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Today's register in numbers */}
      <section className="section" aria-labelledby="s3">
        <div className="wrap">
          <h2 id="s3">The register in numbers</h2>
          <p className="lede">
            From the last full run, {fmtDateTimeUtc(reg.at)} ({ago(reg.at)}). The rulings behind every number are in the register.
          </p>
          <p className="small soft" style={{ marginTop: 6 }}>
            {hbFresh
              ? `The worker is running: heartbeat ${ago(hb!.at)}${hb!.lastHourly?.at ? `, last scheduled run ${ago(hb!.lastHourly.at)}` : ""}, next ${hb!.nextHourly ? fmtDateTimeUtc(hb!.nextHourly) : "at :05"}.`
              : hb?.at
                ? `The worker's last heartbeat was ${ago(hb.at)}; the numbers below are from its last run.`
                : "The scheduled worker has not reported yet; the numbers below come from a run started by hand."}
          </p>
          <div className="figures" style={{ marginTop: 20 }}>
            <div>
              <div className="n num">{fmtInt(ruled.length)}</div>
              <div className="l">Solana filings ruled</div>
            </div>
            <div>
              <div className="n num">{fmtInt(totals.claims)}</div>
              <div className="l">claims checked</div>
            </div>
            <div>
              <div className="n num">{fmtInt(totals.substantiveHolds)}</div>
              <div className="l">hold against the chain</div>
            </div>
            <div>
              <div className="n num">{fmtInt(openNotices)}</div>
              <div className="l">open notices{withdrawnNotices ? ` (${withdrawnNotices} withdrawn)` : ""}</div>
            </div>
            <div>
              <div className="n num">{fmtInt(totals.differs + totals.breached)}</div>
              <div className="l">differ from the chain</div>
            </div>
            <div>
              <div className="n num">{fmtInt(totals.doesnt_add_up)}</div>
              <div className="l">don&apos;t add up by their own numbers</div>
            </div>
            <div>
              <div className="n num">{fmtInt(totals.changed)}</div>
              <div className="l">changed since filing</div>
            </div>
            <div>
              <div className="n num">{fmtInt(totals.cant_check - totals.existence)}</div>
              <div className="l">can&apos;t be checked from public data</div>
            </div>
            <div>
              <div className="n num">{fmtInt(totals.identity)}</div>
              <div className="l">identity checks confirmed (mint address), counted apart</div>
            </div>
            <div>
              <div className="n num">{fmtInt(totals.existence)}</div>
              <div className="l">addresses exist, role not checked</div>
            </div>
          </div>
          <div className="paper paper-pad" style={{ marginTop: 28 }}>
            <ul className="docket">
              {ruled.slice(0, 6).map((r) => (
                <li key={r.meta.slug}>
                  <Link className="docket-row" href={`/filings/${r.meta.slug}`} style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.4fr)" }}>
                    <span>
                      <span className="issuer">{r.meta.issuer}</span> <span className="soft small">{r.meta.ticker}</span>
                      <div className="sub">Filed {fmtDate(r.meta.filedDate)}</div>
                    </span>
                    <span className="strip-cell">
                      <Strip marks={r.strip} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginTop: 16, alignItems: "center" }}>
              <Legend />
              <Link href="/register">All {ruled.length} filings</Link>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Watch a breach get caught */}
      <section className="section" aria-labelledby="s4">
        <div className="wrap">
          <h2 id="s4">Watch a breach get caught</h2>
          <p className="lede">Real breaches can&apos;t be summoned on demand, so Sworn runs its own labelled demonstration token on Solana devnet and breaks its own filing in front of you.</p>
          <div className="grid-2" style={{ marginTop: 24 }}>
            <div className="paper paper-pad">
              <span className="ribbon-demo">Demonstration filing written by Sworn</span>
              <p className="typed" style={{ marginTop: 16 }}>
                §8 Team vesting wallet: 250,000,000 EXHBT, locked, no transfers before 30 June 2027.
              </p>
              <ol className="small" style={{ paddingLeft: 18, margin: "8px 0 0" }}>
                <li>You press Stage the breach. Sworn&apos;s own key moves 5,000,000 EXHBT out of the team wallet.</li>
                <li>The watcher sees the transfer on chain and the examiner rules the lock claim Breached.</li>
                <li>A notice is filed and sealed in a memo. Cure sends the tokens back two minutes later.</li>
              </ol>
            </div>
            <div className="paper paper-pad">
              <h3>Status</h3>
              <p className="small" style={{ marginTop: 8 }}>
                The demonstration token is designed and the devnet notary is live, but the token is not minted yet, so there are no stagings to time. Latency figures will appear here only once they are measured.
              </p>
              <div className="actions" style={{ marginTop: 12 }}>
                <Link href="/demo" className="btn">
                  Read how the demonstration works
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. How the agent works */}
      <section className="section" aria-labelledby="s5">
        <div className="wrap">
          <h2 id="s5">How the agent works</h2>
          <p className="lede">Six jobs, run in order, each written to a public log with its reason and every call it made. The model reads; code rules.</p>
          <ol className="steps" style={{ marginTop: 20 }}>
            {steps.map((s) => (
              <li key={s.actor}>
                <div>
                  <div className="who">{s.who}</div>
                  <div className="small">{s.does}</div>
                </div>
                <div className="small soft">
                  {s.last ? (
                    <>
                      Last entry, {fmtDateTimeUtc(s.last.e.at)}: {s.last.e.action}
                      {s.last.e.subject ? ` (${s.last.e.subject})` : ""}. <Link href={`/agent?actor=${s.actor}#e-${s.last.idx}`}>Open in the agent log</Link>
                    </>
                  ) : (
                    "No entry yet."
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 6. Three real findings */}
      <section className="section" aria-labelledby="s6">
        <div className="wrap">
          <h2 id="s6">Three real rulings</h2>
          <p className="lede">Two that need an answer and one that holds. All three come with their exhibits.</p>
          <div className="grid-3" style={{ marginTop: 24 }}>
            {findings.map((f) =>
              f.r && f.c ? (
                <div key={f.c.id} className="paper paper-pad" style={{ padding: 24 }}>
                  <div className="small soft" style={{ fontWeight: 600 }}>
                    {f.who}
                  </div>
                  <p className="typed" style={{ fontSize: 14, lineHeight: "22px", margin: "10px 0 14px" }}>
                    {f.c.quote.length > 170 ? f.c.quote.slice(0, 167).replace(/\s+\S*$/, "") + " …" : f.c.quote}
                  </p>
                  <Stamp verdict={f.r.verdict} id={f.c.id} />
                  <p style={{ fontWeight: 600, margin: "12px 0 6px" }}>{f.r.headline}</p>
                  <p className="small soft">{f.r.shows.length > 260 ? f.r.shows.slice(0, 257).replace(/\s+\S*$/, "") + "…" : f.r.shows}</p>
                  <p className="small">
                    <Link href={`/filings/${f.slug}#${f.c.id}`}>
                      See the {f.r.exhibits.length} call{f.r.exhibits.length === 1 ? "" : "s"} behind it
                    </Link>
                  </p>
                </div>
              ) : null,
            )}
          </div>
        </div>
      </section>

      {/* 7. Model vs data */}
      <section className="section" aria-labelledby="s7">
        <div className="wrap">
          <h2 id="s7">How well the reader reads</h2>
          <p className="lede">
            Before the model ever ran, we labelled {ev?.totals?.labelled ?? 0} claims by hand in four filings. The first run, unedited, found {ev?.totals?.found ?? 0} of them ({Math.round((ev?.totals?.recall ?? 0) * 100)}%). We publish the misses.
          </p>
          <div className="paper paper-pad" style={{ marginTop: 20 }}>
            <table className="table stack">
              <thead>
                <tr>
                  <th>Filing</th>
                  <th className="r">Labelled by hand</th>
                  <th className="r">Found by the reader</th>
                  <th className="r">Recall</th>
                  <th>Missed</th>
                </tr>
              </thead>
              <tbody>
                {(ev?.filings ?? []).map((f: any) => (
                  <tr key={f.slug}>
                    <td data-k="Filing">
                      <Link href={`/filings/${f.slug}`}>{f.slug[0].toUpperCase() + f.slug.slice(1)}</Link>
                    </td>
                    <td className="r num" data-k="Labelled">{f.labelled}</td>
                    <td className="r num" data-k="Found">{f.found}</td>
                    <td className="r num" data-k="Recall">{Math.round(f.recall * 100)}%</td>
                    <td className="small soft" data-k="Missed">
                      {f.rows
                        .filter((r: any) => r.result !== "found" && r.result !== "found by rules")
                        .map((r: any) => r.what)
                        .slice(0, 3)
                        .join("; ") || "none"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="tiny soft" style={{ marginTop: 12 }}>
              A missed claim is never ruled, so it can&apos;t be ruled wrongly; it is a gap in coverage. Claims the guard struck are listed on each ruling page. <Link href="/docs#eval">How the evaluation works</Link>.
            </p>
          </div>
        </div>
      </section>

      {/* 8. Coingecko and Solana at work */}
      <section className="section" aria-labelledby="s8">
        <div className="wrap">
          <h2 id="s8">Coingecko and Solana at work</h2>
          <p className="lede">Every call the agent made, counted from its own log. Calls served from cache are counted separately and cost nothing.</p>
          <div className="grid-2" style={{ marginTop: 20 }}>
            <div className="paper paper-pad">
              <h3>Coingecko API</h3>
              <table className="table" style={{ marginTop: 10 }}>
                <thead>
                  <tr>
                    <th>Endpoint</th>
                    <th className="r">Calls</th>
                    <th className="r">Cached</th>
                  </tr>
                </thead>
                <tbody>
                  {cg.map((r) => (
                    <tr key={r.endpoint}>
                      <td className="code" style={{ fontSize: 12.5, overflowWrap: "anywhere" }}>{r.endpoint}</td>
                      <td className="r num">{fmtInt(r.calls)}</td>
                      <td className="r num">{fmtInt(r.cached)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="tiny soft" style={{ marginTop: 10 }}>
                {fmtInt(stats.credits)} credits used by the worker so far. <Link href="/docs#sources">Exact paths and cadence</Link>.
              </p>
            </div>
            <div className="paper paper-pad">
              <h3>Solana</h3>
              <table className="table" style={{ marginTop: 10 }}>
                <thead>
                  <tr>
                    <th>Mainnet RPC method</th>
                    <th className="r">Calls</th>
                  </tr>
                </thead>
                <tbody>
                  {rpc.map((r) => (
                    <tr key={r.endpoint}>
                      <td className="code" style={{ fontSize: 12.5 }}>{r.endpoint}</td>
                      <td className="r num">{fmtInt(r.calls)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3 style={{ marginTop: 20, fontSize: 17 }}>Seals on devnet</h3>
              {seal?.tx ? (
                <p className="small" style={{ marginTop: 6 }}>
                  {seal.id}: {fmtInt(seal.count)} rulings, root <code className="code">{seal.root.slice(0, 16)}…</code>, {fmtDateTimeUtc(seal.at)}. <a href={explorerTx(seal.tx, seal.cluster)}>Memo tx {short(seal.tx, 6)}</a>
                </p>
              ) : (
                <p className="small soft">No seal yet.</p>
              )}
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <Attribution />
          </div>
        </div>
      </section>

      {/* 9. Pricing */}
      <section className="section" aria-labelledby="s9">
        <div className="wrap">
          <h2 id="s9">Fee schedule</h2>
          <p className="lede">The register is public and free. Fees pay for speed, volume and tooling, never for a ruling.</p>
          <div className="paper paper-pad" style={{ marginTop: 20 }}>
            <FeeRows />
            <p className="small soft" style={{ marginTop: 14 }}>
              Fees never change a ruling, and no tier can hide or delay a notice. <Link href="/about#independence">Independence policy</Link>.
            </p>
          </div>
        </div>
      </section>

      {/* 10. Limits */}
      <section className="section" aria-labelledby="s10">
        <div className="wrap">
          <h2 id="s10">What Sworn cannot swear to</h2>
          <div className="grid-3" style={{ marginTop: 16 }}>
            {[
              ["Movements, not reasons", "The chain shows that a wallet emptied, not why. A Differs ruling asks the issuer to explain; it does not accuse."],
              ["Off-chain facts", "Market-maker terms, team vesting contracts and legal entities are not on chain. Those claims stay Can't check until a wallet is declared."],
              ["What the reader misses", `The reader found ${Math.round((ev?.totals?.recall ?? 0) * 100)}% of hand-labelled claims on its first run. Missed claims are not ruled at all.`],
              ["Multisig internals", "Sworn reads a Squads threshold and voters. It cannot see who holds each key."],
              ["Indexing lag", "Coingecko's on-chain data can trail the chain by minutes. Rulings name the slot and time they read."],
              ["Tolerances", "Every comparison has a stated tolerance. A different tolerance could change a ruling, so each one is published."],
            ].map(([t, d]) => (
              <div key={t}>
                <h3 style={{ fontSize: 17 }}>{t}</h3>
                <p className="small">{d}</p>
              </div>
            ))}
          </div>
          <p className="small" style={{ marginTop: 8 }}>
            <Link href="/docs#limits">The full list of limits</Link>
          </p>
        </div>
      </section>

      {/* 11. For agents */}
      <section className="section" aria-labelledby="s11">
        <div className="wrap">
          <h2 id="s11">For other agents</h2>
          <p className="lede">The rulings are plain JSON with their hashes, so another agent can check a token&apos;s disclosure without trusting Sworn&apos;s word.</p>
          <div className="grid-2" style={{ marginTop: 20 }}>
            <div className="paper paper-pad">
              <h3>Read a ruling now</h3>
              <pre className="code" style={{ marginTop: 10 }}>curl /api/rulings/jito{"\n"}curl /api/notices{"\n"}curl /api/seal{"\n"}curl /api/health</pre>
              <p className="small soft" style={{ marginTop: 10 }}>
                Each ruling carries its rule, verdict, exhibits and sha256 hash. Recompute the hash, find it in the seal&apos;s leaves, and read the root from the devnet memo.
              </p>
            </div>
            <div className="paper paper-pad">
              <h3>Next: MCP tools and paid bundles</h3>
              <p className="small" style={{ marginTop: 10 }}>
                An MCP server with tools to list filings, get a ruling, explain a verdict and check a wallet, and a per-ruling paid endpoint over x402 in USDC on Solana. Both are planned for the next build and are not live yet.
              </p>
              <Link href="/docs#api" className="small">
                The interface as planned
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 12. Closing */}
      <section className="section" aria-labelledby="s12">
        <div className="wrap">
          <div className="paper paper-pad" style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <h2 id="s12">Read a filing the way an auditor would</h2>
              <p className="soft" style={{ marginTop: 8, marginBottom: 0 }}>
                Every claim, its ruling, and the calls that prove it, for {ruled.length} Solana filings.
              </p>
            </div>
            <div className="actions">
              <Link href="/register" className="btn primary">
                Open the register
              </Link>
              <Link href="/docs" className="btn">
                Read the rules
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
