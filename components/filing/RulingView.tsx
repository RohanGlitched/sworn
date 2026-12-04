// One ruling, as the main pane of the filing page: the claim's quote, the finding, an evidence
// timeline, every call it rests on, and its Merkle proof. A withheld ruling shows only its notice.
import Link from "next/link";
import type { Exhibit, Ruling, TimelineRow } from "@/lib/core/types";
import { fmt, fmtDate, fmtDateTimeUtc, fmtInt, fmtTimeUtc, fmtUsd } from "@/lib/core/numbers";
import { explorerTx, short, sourceName } from "@/lib/view/ui";
import { callName, RULE_TITLES } from "@/app/_lib/site";
import { I, type IconName } from "@/components/ui/Icons";
import { Pill } from "@/components/ui/verdict";
import { Copy } from "@/components/ui/Copy";

export interface RulingCtx {
  issuer: string;
  ticker: string;
  filedDate: string;
  authored: string;
  sourceUrl: string;
  cluster?: string;
  seal: { id: string; at: string; tx?: string; cluster: string; root: string } | null;
  /** the version of each rule the examiner runs today */
  current?: Record<string, number>;
}

export interface RulingItem {
  id: string;
  r: Ruling;
  sect: string;
  quote: string;
  /** claim ids that share this ruling (identical rulings in one section print once) */
  group: string[];
  proof: { index: number; count: number; steps: { side: string; hash: string }[] } | null;
}

const icon = (e: Exhibit): IconName => (e.source === "coingecko" ? "gecko" : e.source === "solana-rpc" ? "cube" : e.source === "arithmetic" ? "hash" : "doc");
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Burns and transfers the ruling names in its own words: "burned on 18 Sep 2026 (tx 5Mx62F…n3gcrq)". */
function namedTx(shows: string): { date: string; what: string; head: string; tail: string }[] {
  const out: { date: string; what: string; head: string; tail: string }[] = [];
  const re = /([\d,.]+\s+\S+)\s+were\s+(burned|moved|sent|transferred)[^()]*?\bon\s+(\d{1,2} \w{3} \d{4})\s+\(tx\s+(\w+)…(\w+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(shows))) out.push({ what: `${m[1]} ${m[2]}`, date: m[3], head: m[4], tail: m[5] });
  return out;
}

interface Ev {
  t: number;
  when: string;
  icon: IconName;
  title: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "find" | "ok" | "seal";
}

function events(it: RulingItem, ctx: RulingCtx): Ev[] {
  const { r } = it;
  const ev: Ev[] = [];
  const day = (s: string) => Date.parse(s.length === 10 ? s + "T00:00:00Z" : s);
  ev.push({ t: day(ctx.filedDate), when: fmtDate(ctx.filedDate), icon: "doc", title: `${ctx.issuer} files the statement`, sub: r.said || undefined });
  for (const row of (r.timeline ?? []).slice(0, 8)) ev.push(moveEvent(row, ctx));
  if ((r.timeline?.length ?? 0) > 8) ev.push({ t: Date.parse(r.timeline![8].at), when: "", icon: "layers", title: `${r.timeline!.length - 8} more movements`, sub: "Every one is in the JSON for this filing." });
  const txs = r.exhibits.filter((e) => e.explorer);
  for (const n of namedTx(r.shows)) {
    const ex = txs.find((e) => e.explorer!.includes(n.head));
    const d = Date.parse(n.date + " UTC");
    if (Number.isNaN(d)) continue;
    ev.push({
      t: d,
      when: n.date,
      icon: "flame",
      tone: "find",
      title: `${n.what}`,
      sub: ex ? (
        <a href={ex.explorer} rel="noopener">
          tx {n.head}…{n.tail}
        </a>
      ) : (
        `tx ${n.head}…${n.tail}`
      ),
    });
  }
  const calls = r.exhibits.filter((e) => e.source === "coingecko" || e.source === "solana-rpc");
  if (calls.length) {
    const ts = calls.map((e) => Date.parse(e.at)).filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
    const cg = calls.filter((e) => e.source === "coingecko").length;
    const rpc = calls.length - cg;
    ev.push({
      t: ts[0] ?? Date.parse(r.checkedAt) - 1,
      when: ts[0] ? fmtTimeUtc(new Date(ts[0]).toISOString()) : "",
      icon: "spark",
      title: `${calls.length} call${calls.length === 1 ? "" : "s"} read`,
      sub: [cg ? `${cg} to Coingecko` : "", rpc ? `${rpc} to Solana RPC` : ""].filter(Boolean).join(", ") + (ts.length > 1 ? `, ${fmtTimeUtc(new Date(ts[0]).toISOString())} to ${fmtTimeUtc(new Date(ts[ts.length - 1]).toISOString())}` : ""),
    });
  }
  ev.push({
    t: Date.parse(r.checkedAt),
    when: fmtDateTimeUtc(r.checkedAt),
    icon: "gavel",
    tone: r.verdict === "holds" ? "ok" : "find",
    title: `Ruled by ${r.rule}, version ${r.ruleVersion}${lagOf(r, ctx) ? `; current is version ${ctx.current![r.rule]}` : ""}`,
    sub: r.slot ? `At slot ${fmtInt(r.slot)}` : undefined,
  });
  if (it.proof && ctx.seal)
    ev.push({
      t: Math.max(Date.parse(ctx.seal.at), Date.parse(r.checkedAt) + 1),
      when: fmtDateTimeUtc(ctx.seal.at),
      icon: "seal",
      tone: "seal",
      title: `Its hash is in seal ${ctx.seal.id} on Solana ${ctx.seal.cluster === "devnet" ? "devnet" : ctx.seal.cluster}`,
      sub: ctx.seal.tx ? (
        <a href={explorerTx(ctx.seal.tx, ctx.seal.cluster)} rel="noopener">
          Memo {short(ctx.seal.tx, 6)}
        </a>
      ) : undefined,
    });
  return ev.sort((a, b) => a.t - b.t);
}

function moveEvent(row: TimelineRow, ctx: RulingCtx): Ev {
  const out = row.change < 0;
  const amt = `${fmtInt(Math.abs(row.change))} ${ctx.ticker}`;
  const who = row.counterpartyDeclared ? `the declared ${row.counterpartyDeclared} wallet` : row.counterparty ? short(row.counterparty, 4) : null;
  return {
    t: Date.parse(row.at),
    when: fmtDateTimeUtc(row.at),
    icon: row.kind === "burn" ? "flame" : out ? "up" : "down",
    tone: out ? "find" : "ok",
    title: row.kind === "burn" ? `${amt} burned` : `${amt} ${out ? "out" : "in"}${who ? (out ? ` to ${who}` : ` from ${who}`) : ""}`,
    sub: (
      <>
        Balance after {fmtInt(row.balanceAfter)}
        {row.via ? `, via ${row.via}` : ""}.{" "}
        <a href={explorerTx(row.tx, ctx.cluster)} rel="noopener">
          tx {short(row.tx, 5)}
        </a>
      </>
    ),
  };
}

const lagOf = (r: Ruling, ctx: RulingCtx) => !!ctx.current?.[r.rule] && r.ruleVersion < ctx.current[r.rule];

export function RulingView({ it, ctx, first }: { it: RulingItem; ctx: RulingCtx; first?: boolean }) {
  const { r } = it;
  const held = r.verdict === "under_review";
  const lag = lagOf(r, ctx);
  const title = RULE_TITLES[r.rule] ?? r.rule;
  return (
    <article className={`fl-r${first ? " on" : ""}`} id={it.id} data-rid={it.id} aria-labelledby={`h-${it.id}`}>
      <div className="fl-r-top">
        <Pill v={r.verdict} lg />
        <span className="chip" title={title}>
          <I name="gavel" />
          {r.rule} v{r.ruleVersion}
        </span>
        {it.sect ? <span className="chip">{it.sect}</span> : null}
        {!held && r.exhibits.length ? (
          <span className="chip">
            <I name="link" />
            {r.exhibits.length} exhibit{r.exhibits.length === 1 ? "" : "s"}
          </span>
        ) : null}
        {it.group.length > 1 ? <span className="chip">{it.group.length} claims, one ruling</span> : null}
        <span className="fl-r-when">
          Checked {fmtDateTimeUtc(r.checkedAt)}
          {r.cgAsOf ? `, Coingecko as of ${fmtTimeUtc(r.cgAsOf)}` : ""}
        </span>
      </div>

      {lag ? (
        <p className="fl-lag" role="note">
          <I name="clock" />
          <span>
            Ruled under {r.rule} v{r.ruleVersion}, current v{ctx.current![r.rule]}, re-ruling queued. The next hourly run applies the current rule; this ruling stays as it was until then.
          </span>
        </p>
      ) : null}
      {held ? null : (
        <>
      {r.rule === "C-102" ? (
        <>
          <p className="fl-dc-k">
            <I name="gecko" />
            Sworn&apos;s check on Coingecko data
          </p>
          <h2 className="fl-q fl-dc long" id={`h-${it.id}`}>
            {it.quote}
          </h2>
          <p className="fl-src">
            Not a quote from the filing: Sworn compared the wallets the filing declares with Coingecko&apos;s own supply figures for {ctx.issuer}. <span className="faint">{title}.</span>
          </p>
        </>
      ) : (
        <>
      <h2 className={`fl-q${it.quote.length > 170 ? " long" : ""}`} id={`h-${it.id}`}>
        &ldquo;{it.quote.length > 420 ? it.quote.slice(0, 417).replace(/\s+\S*$/, "") + " …" : it.quote}&rdquo;
      </h2>
      <p className="fl-src">
        Quoted from {it.sect || "the filing"} of {ctx.issuer}&apos;s filing of {fmtDate(ctx.filedDate)}, {ctx.authored}.{" "}
        <span className="faint">
          {title}. Claim {it.group.join(", ")}.
        </span>
      </p>
        </>
      )}

        </>
      )}
      {held ? (
        <div className="fl-held">
          <span className="ic" aria-hidden="true">
            <I name="clock" />
          </span>
          <div>
            <b>Held for hand-check</b>
            <p>A claim in this filing is held until a person has checked it by hand and the issuer has had 48 hours&apos; notice.</p>
          </div>
        </div>      ) : (
        <>
          <div className="fl-find">
            <div className="fl-find-h">
              <I name={r.verdict === "holds" ? "check" : r.verdict === "cant_check" ? "eye" : r.verdict === "changed" ? "flame" : "spark"} />
              <span>{r.headline}</span>
            </div>
            <div className="fl-cmp">
              <div>
                <span className="k">The filing says</span>
                <p>{r.said || "Nothing more than the quote above."}</p>
              </div>
              <div>
                <span className="k">{r.decidedBy?.includes("coingecko") && !r.decidedBy.includes("chain") ? "Coingecko shows" : r.verdict === "doesnt_add_up" ? "The arithmetic shows" : "The chain shows"}</span>
                <p>{r.shows}</p>
              </div>
            </div>
            {r.delta && (r.delta.tokens || r.delta.percent) ? (
              <div className="fl-delta">
                {r.delta.tokens ? (
                  <span>
                    <b className="num">
                      {r.delta.tokens > 0 ? "+" : "−"}
                      {fmtInt(Math.abs(r.delta.tokens))}
                    </b>{" "}
                    {ctx.ticker}
                  </span>
                ) : null}
                {r.delta.percent ? (
                  <span>
                    <b className="num">
                      {r.delta.percent > 0 ? "+" : "−"}
                      {fmt(Math.abs(r.delta.percent), 2)}%
                    </b>{" "}
                    against the filing
                  </span>
                ) : null}
                {r.delta.usd ? (
                  <span>
                    <b className="num">{fmtUsd(Math.abs(r.delta.usd))}</b> at today&apos;s Coingecko price
                  </span>
                ) : null}
              </div>
            ) : null}
            {r.moved ? (
              <p className="fl-moved">
                Since {fmtDate(r.moved.since)}: {fmtInt(r.moved.transfers)} transfer{r.moved.transfers === 1 ? "" : "s"} out, {fmtInt(r.moved.tokens)} {ctx.ticker}
                {r.moved.usd ? ` (${fmtUsd(r.moved.usd)})` : ""}
                {r.moved.toDeclared ? `, ${fmtInt(r.moved.toDeclared)} of them to other declared wallets` : ""}
                {r.moved.burned ? `, ${fmtInt(r.moved.burned)} burned` : ""}
                {r.moved.capped ? ". The history read stops at its page limit." : "."}
              </p>
            ) : null}
          </div>

          <dl className="fl-props-inline">
            {r.tolerance ? (
              <div>
                <dt>Tolerance</dt>
                <dd>{r.tolerance}</dd>
              </div>
            ) : null}
            {r.decidedBy?.length ? (
              <div>
                <dt>Decided by</dt>
                <dd>{r.decidedBy.map((d) => (d === "chain" ? "the chain" : d === "coingecko" ? "Coingecko" : "the filing")).join(" and ")}</dd>
              </div>
            ) : null}
            <div>
              <dt>Asks the issuer</dt>
              <dd>{r.explanationRequested ? "To explain" : "Nothing"}</dd>
            </div>
          </dl>
          {r.note ? <p className="fl-note">{r.note}</p> : null}

          <section className="fl-block" aria-label="Evidence timeline">
            <h3>Evidence timeline</h3>
            <ol className="fl-tl">
              {events(it, ctx).map((e, i) => (
                <li key={i} className={e.tone ?? ""}>
                  <span className="ic" aria-hidden="true">
                    <I name={e.icon} />
                  </span>
                  <div className="b">
                    <span className="t">{e.title}</span>
                    {e.sub ? <span className="s">{e.sub}</span> : null}
                  </div>
                  <span className="w num">{e.when}</span>
                </li>
              ))}
            </ol>
          </section>

          {r.exhibits.length ? (
            <section className="fl-block" aria-label="Exhibits">
              <h3>
                Exhibits <span>{r.exhibits.length}</span>
              </h3>
              <ul className="fl-ex">
                {r.exhibits.map((e, i) => (
                  <li key={i}>
                    <details>
                      <summary>
                        <span className="lt" aria-hidden="true">
                          {LETTERS[i] ?? i + 1}
                        </span>
                        <span className={`src ${e.source}`} aria-hidden="true">
                          <I name={icon(e)} />
                        </span>
                        <span className="what">
                          <span className="lb">{e.label}</span>
                          <span className="call mono">{callName(e)}</span>
                        </span>
                        <span className="meta num">
                          {e.cached ? <span className="tag">cached</span> : null}
                          {typeof e.ms === "number" ? `${fmtInt(e.ms)} ms` : ""}
                        </span>
                        <I name="chev" className="cv" />
                      </summary>
                      <div className="fl-ex-b">
                        <dl className="kv">
                          <dt>Source</dt>
                          <dd>{sourceName(e.source, ctx.cluster)}</dd>
                          <dt>Read at</dt>
                          <dd>
                            {fmtDateTimeUtc(e.at)}
                            {e.slot ? `, slot ${fmtInt(e.slot)}` : ""}
                            {e.status ? `, HTTP ${e.status}` : ""}
                          </dd>
                          {e.url ? (
                            <>
                              <dt>{e.method ? "RPC" : "URL"}</dt>
                              <dd className="mono" title={e.url}>
                                {e.method ? `${e.method}` : e.url.replace(/^https?:\/\//, "")}
                              </dd>
                            </>
                          ) : null}
                          {e.sha256 ? (
                            <>
                              <dt>sha256</dt>
                              <dd className="fl-hash">
                                <span className="mono">{e.sha256}</span>
                                <Copy text={e.sha256} label="Copy" />
                              </dd>
                            </>
                          ) : null}
                          {e.explorer ? (
                            <>
                              <dt>Explorer</dt>
                              <dd>
                                <a className="ln" href={e.explorer} rel="noopener">
                                  Open the transaction
                                </a>
                              </dd>
                            </>
                          ) : null}
                        </dl>
                        {e.manifest?.length ? (
                          <details className="fl-manifest">
                            <summary>
                              {e.manifest.length} page{e.manifest.length === 1 ? "" : "s"} over {new Set(e.manifest.map((m) => m.window)).size} window{new Set(e.manifest.map((m) => m.window)).size === 1 ? "" : "s"}, hashed
                            </summary>
                            <ul>
                              {e.manifest.map((m, k) => (
                                <li key={k}>
                                  <span>{m.window}, page {m.page}</span>
                                  <span className="num">{fmtInt(m.rows)} rows</span>
                                  <span className="mono">{m.sha256 ? short(m.sha256, 6) : "no body"}</span>
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : null}
                        {e.excerpt ? (
                          <figure className="code fl-excerpt">
                            <figcaption className="code-bar">Excerpt of the response{e.sha256 ? " the hash covers" : ""}</figcaption>
                            <pre>{e.excerpt.trim()}</pre>
                          </figure>
                        ) : null}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}

      <section className="fl-block" aria-label="Proof">
        <h3>Proof</h3>
        {r.rulingHash ? (
          <div className="fl-proof">
            <div className="fl-proof-h">
              <span className="k">Ruling hash</span>
              <span className="mono">{r.rulingHash}</span>
              <Copy text={r.rulingHash} label="Copy" />
            </div>
            {it.proof && ctx.seal ? (
              <details>
                <summary>
                  Leaf {fmtInt(it.proof.index + 1)} of {fmtInt(it.proof.count)} in seal {ctx.seal.id}, {it.proof.steps.length} steps to the root
                  <I name="chev" className="cv" />
                </summary>
                <ol className="fl-path">
                  {it.proof.steps.map((s, i) => (
                    <li key={i}>
                      <span className="sd">{s.side === "left" ? "Left" : "Right"}</span>
                      <span className="mono">{s.hash}</span>
                    </li>
                  ))}
                  <li className="root">
                    <span className="sd">Root</span>
                    <span className="mono">{ctx.seal.root}</span>
                  </li>
                </ol>
              </details>
            ) : (
              <p className="faint tiny">Not in the latest seal yet. The next sealed run will include it.</p>
            )}
          </div>
        ) : (
          <p className="faint tiny">This ruling has no hash yet.</p>
        )}
      </section>
    </article>
  );
}

