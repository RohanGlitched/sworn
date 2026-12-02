import Link from "next/link";
import type { Metadata } from "next";
import { Bench } from "@/components/bench/Bench";
import { Attribution } from "@/components/Attribution";
import { Awake } from "@/components/Awake";
import { benchFiling } from "@/app/_lib/site";
import { getHealth, getHeartbeat, getLog, getLogDays } from "@/lib/server/data";
import { callStats } from "@/lib/server/stats";
import { fmtDate, fmtDateTimeUtc, fmtInt, fmtTimeUtc } from "@/lib/core/numbers";
import type { LogEntry } from "@/lib/core/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "The agent", description: "Watch the agent check a filing, then read what it did and why: every job, its reason, every call it made and what it cost." };

const ACTORS: { a: LogEntry["actor"]; who: string; what: string }[] = [
  { a: "clerk", who: "Clerk", what: "collects filings" },
  { a: "reader", who: "Reader", what: "lists claims, the only model" },
  { a: "guard", who: "Guard", what: "strikes claims not in the filing" },
  { a: "examiner", who: "Examiner", what: "rules each claim" },
  { a: "crier", who: "Crier", what: "files notices" },
  { a: "notary", who: "Notary", what: "seals on Solana" },
  { a: "watcher", who: "Watcher", what: "follows the demonstration lock" },
  { a: "scheduler", who: "Scheduler", what: "runs the timetable" },
];
const WHO = Object.fromEntries(ACTORS.map((x) => [x.a, x.who]));

const why = (r: string) =>
  r
    .replace(/^trigger: /, "")
    .replace(/ · /g, "; ")
    .replace(/^schedule \(hourly\)/, "the hourly schedule")
    .replace(/^schedule \(daily\)/, "the daily sweep");

// who or what started a run, in plain words
const starter = (reason: string, actor: string) => {
  const r = reason.replace(/^trigger: /, "");
  if (/^schedule \(hourly\)/.test(r)) return "the hourly schedule";
  if (/^schedule \(daily\)|daily 03/.test(r)) return "the daily sweep";
  if (/^service start/.test(r)) return "the service starting";
  if (/^watcher \(/.test(r)) return "the watcher, when the demonstration lock moved";
  if (/^watcher/.test(r)) return "the watcher";
  if (/^manual/.test(r)) return "hand, from the command line";
  if (/^(request|site|api)/.test(r)) return "a request from the site";
  return `the ${(WHO[actor] ?? actor).toLowerCase()}`;
};

export default async function AgentPage({ searchParams }: { searchParams: Promise<{ actor?: string; day?: string; f?: string }> }) {
  const { actor, day, f } = await searchParams;
  const slug = f && /^[a-z0-9-]{1,40}$/.test(f) ? f : "jito";
  const [days, health, hb, stats, bench] = await Promise.all([getLogDays(), getHealth(), getHeartbeat(), callStats(), benchFiling(slug).then((b) => b ?? benchFiling("jito"))]);
  const d = day && days.includes(day) ? day : days[0];
  const all = d ? await getLog(d) : [];
  const indexed = all.map((e, i) => ({ e, i }));
  const list = actor ? indexed.filter((x) => x.e.actor === actor) : indexed;
  // group by run, newest run first
  const runs: { id: string; at: string; items: typeof list }[] = [];
  for (const x of list) {
    let g = runs.find((r) => r.id === x.e.runId);
    if (!g) runs.push((g = { id: x.e.runId, at: x.e.at, items: [] }));
    g.items.push(x);
  }
  runs.sort((a, b) => (a.at < b.at ? 1 : -1));
  const dayCost = all.reduce(
    (s, e) => ({ credits: s.credits + (e.cost?.credits ?? 0), inT: s.inT + (e.cost?.inputTokens ?? 0), outT: s.outT + (e.cost?.outputTokens ?? 0), lamports: s.lamports + (e.cost?.lamports ?? 0), calls: s.calls + (e.calls?.filter((c) => !c.cached).length ?? 0) }),
    { credits: 0, inT: 0, outT: 0, lamports: 0, calls: 0 },
  );
  const q = (a?: string) => `/agent?${new URLSearchParams({ ...(a ? { actor: a } : {}), ...(day ? { day } : {}), ...(f ? { f } : {}) }).toString()}#log`;

  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <div className="pg-head">
            <div>
              <h1>The agent at work</h1>
              <p className="lede">
                Below is the worker&apos;s last recorded run on one filing, replayed call by call. Under it is the log of everything the agent did, with the reason it acted. Reasons are rule text, never model output.
              </p>
            </div>
            <dl className="pg-facts">
              <div>
                <dt>Next hourly run</dt>
                <dd className="pg-when">{hb?.nextHourly ? fmtTimeUtc(hb.nextHourly) : "not scheduled"}</dd>
              </div>
              <div>
                <dt>Next daily sweep</dt>
                <dd className="pg-when">{hb?.nextDaily ? fmtTimeUtc(hb.nextDaily) : "not scheduled"}</dd>
              </div>
              <div>
                <dt>Coingecko credits this month</dt>
                <dd>{fmtInt(health.creditsMonth ?? 0)}</dd>
              </div>
              <div>
                <dt>Monthly share</dt>
                <dd>{fmtInt(health.creditsMonthlyShare ?? 60000)}</dd>
              </div>
            </dl>
          </div>
          <div className="agent-awake">
            <Awake initial={hb ? { at: hb.at ?? null, host: hb.host ?? null, current: hb.current ?? null, nextHourly: hb.nextHourly ?? null } : null} />
          </div>
        </div>
        {bench && (
          <div className="wrap wrap-wide" id="bench">
            <Bench initial={bench} />
          </div>
        )}
        <div className="wrap">
          <div className="bench-after">
            <Attribution />
            {bench && (
              <Link className="textlink" href={`/filings/${bench.slug}`}>
                Read the {bench.issuer} ruling in full
              </Link>
            )}
          </div>
        </div>
      </section>

      <section className="sec" id="log" aria-labelledby="log-h">
        <div className="wrap">
          <div className="sec-head">
            <h2 id="log-h">What the agent did and why</h2>
            <p className="lede">
              {d ? `${fmtInt(all.length)} entries on ${fmtDate(d)}, grouped by run. ${fmtInt(dayCost.calls)} calls made that day (cache hits not counted), ${fmtInt(dayCost.credits)} Coingecko credits, ${fmtInt(dayCost.inT + dayCost.outT)} model tokens and ${fmtInt(dayCost.lamports)} lamports in devnet fees.` : "No entries yet."}
            </p>
          </div>
          <nav className="reg-chips" aria-label="Show one part of the agent">
            <Link href={q()} className="chip" aria-pressed={!actor} aria-current={!actor ? "page" : undefined}>
              Everything <span className="faint">{all.length}</span>
            </Link>
            {ACTORS.map((x) => {
              const n = all.filter((e) => e.actor === x.a).length;
              return n ? (
                <Link key={x.a} href={q(x.a)} className="chip" aria-pressed={actor === x.a} aria-current={actor === x.a ? "page" : undefined} title={x.what}>
                  {x.who} <span className="faint">{n}</span>
                </Link>
              ) : null;
            })}
          </nav>

          <div className="runs">
            {runs.length === 0 && <p className="soft">No entries for this part of the agent on {fmtDate(d)}. Every entry carries its trigger: a schedule, the watcher, a request from the site, or a run started by hand.</p>}
            {runs.slice(0, 30).map((r, k) => {
              const calls = r.items.reduce((s, x) => s + (x.e.calls?.filter((c) => !c.cached).length ?? 0), 0);
              const first = r.items[0].e;
              return (
                <details key={r.id} className="run" open={k < 2}>
                  <summary>
                    <span className="run-t">
                      {fmtTimeUtc(r.at)}, started by {starter(first.reason, first.actor)}
                    </span>
                    <span className="small soft">
                      {r.items.length} entr{r.items.length === 1 ? "y" : "ies"}, {fmtInt(calls)} call{calls === 1 ? "" : "s"}
                    </span>
                  </summary>
                  <ol className="run-list">
                    {r.items
                      .slice()
                      .reverse()
                      .map(({ e, i }) => (
                        <li key={i} id={`e-${i}`} className={`le a-${e.actor}`}>
                          <span className="le-time tiny">{e.at.slice(11, 19)}</span>
                          <div className="le-body">
                            <p>
                              <b>{WHO[e.actor] ?? e.actor}</b> {e.action}
                              {e.subject ? <span className="soft">, {e.subject}</span> : null}.
                            </p>
                            <p className="small soft">Why: {why(e.reason)}.</p>
                            {e.outputs && <p className="small">Result: {e.outputs}</p>}
                            {(e.calls?.length || e.cost?.credits || e.cost?.inputTokens) && (
                              <details className="le-calls">
                                <summary className="small">
                                  {e.calls?.length ?? 0} call{e.calls?.length === 1 ? "" : "s"}
                                  {e.cost?.credits ? `, ${e.cost.credits} credits` : ""}
                                  {e.cost?.inputTokens ? `, ${fmtInt(e.cost.inputTokens)} + ${fmtInt(e.cost.outputTokens ?? 0)} tokens` : ""}
                                  {e.cost?.lamports ? `, ${fmtInt(e.cost.lamports)} lamports` : ""}
                                </summary>
                                <ul>
                                  {(e.calls ?? []).map((c, j) => (
                                    <li key={j}>
                                      <code className="code">
                                        {c.kind === "coingecko" ? "Coingecko " : c.kind === "solana-rpc" ? "RPC " : c.kind === "vertex" ? "Model " : ""}
                                        {c.what}
                                      </code>
                                      <span className="tiny soft">
                                        {c.cached ? "cache" : c.status ?? ""} {typeof c.ms === "number" ? `${fmtInt(c.ms)} ms` : ""}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              </details>
                            )}
                          </div>
                        </li>
                      ))}
                  </ol>
                </details>
              );
            })}
            {runs.length > 30 && <p className="small soft">The {runs.length - 30} earlier runs of this day are in the raw log.</p>}
          </div>
        </div>
      </section>

      <section className="sec">
        <div className="wrap split">
          <div>
            <h2>Days on record</h2>
            <ul className="docket fl-list">
              {days.slice(0, 10).map((x) => (
                <li key={x}>
                  <Link href={`/agent?day=${x}#log`}>{fmtDate(x)}</Link>
                  {x === d ? <span className="soft small"> (shown)</span> : null}
                </li>
              ))}
            </ul>
            <p className="small soft">The raw log is plain JSON lines, one file per UTC day, published with the register. Last heartbeat {hb?.at ? fmtDateTimeUtc(hb.at) : "none yet"}.</p>
          </div>
          <div>
            <h2>Every call so far</h2>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Source and endpoint</th>
                    <th className="r">Calls</th>
                    <th className="r">Cache hits</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.rows.map((r) => (
                    <tr key={r.kind + r.endpoint}>
                      <td className="code" style={{ fontSize: 12.5 }}>
                        {r.kind === "coingecko" ? "Coingecko " : r.kind === "solana-rpc" ? "RPC " : "Model "}
                        {r.endpoint}
                      </td>
                      <td className="r num">{fmtInt(r.calls)}</td>
                      <td className="r num">{fmtInt(r.cached)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Attribution />
          </div>
        </div>
      </section>
    </>
  );
}
