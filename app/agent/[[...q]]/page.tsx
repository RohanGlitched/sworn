import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Bench } from "@/components/bench/Bench";
import { Attribution } from "@/components/Attribution";
import { Awake } from "@/components/Awake";
import { Docket } from "@/components/Docket";
import { benchFiling } from "@/app/_lib/site";
import { heroCase } from "@/app/_lib/hero";
import { getHealth, getHeartbeat, getLog, getLogDays, getRegister } from "@/lib/server/data";
import { callStats } from "@/lib/server/stats";
import { fmtDate, fmtDateTimeUtc, fmtInt, fmtTimeUtc } from "@/lib/core/numbers";
import type { LogEntry } from "@/lib/core/types";

// The log is addressed by path, not query, so every view is a cached page:
//   /agent                         latest day, everything, newest runs
//   /agent/<day>[/<actor>|all[/p<n>]]   a day, one part of the agent, a page of runs
//   /agent/<day>/run/<runId>        one whole run
// The bench's filing (?f=slug) is picked up in the browser, so it never makes the page dynamic.
export const revalidate = 120;
export async function generateStaticParams() {
  return [{ q: [] as string[] }];
}
export const metadata: Metadata = { title: "The agent", description: "Watch the agent check a filing, then read what it did and why: every job, its reason, every call it made and what it cost." };

const ACTORS: { a: LogEntry["actor"]; who: string; what: string }[] = [
  { a: "clerk", who: "Clerk", what: "collects filings" },
  { a: "reader", who: "Reader", what: "lists claims, the only model" },
  { a: "guard", who: "Guard", what: "strikes claims not in the filing" },
  { a: "examiner", who: "Examiner", what: "rules each claim" },
  { a: "crier", who: "Crier", what: "files notices" },
  { a: "notary", who: "Notary", what: "seals on Solana devnet" },
  { a: "watcher", who: "Watcher", what: "follows the demonstration lock" },
  { a: "scheduler", who: "Scheduler", what: "runs the timetable" },
];
const WHO = Object.fromEntries(ACTORS.map((x) => [x.a, x.who]));

const why = (r: string) =>
  r
    .replace(/^trigger: /, "")
    .replace(/^[a-z]+\.[a-z_-]+:\s*/i, "")
    .replace(/ · /g, "; ")
    .replace(/\(getMultipleAccounts poll\)/g, "(found by the watcher's poll)")
    .replace(/^watcher:\s*token account changed/i, "a declared wallet's token account changed")
    .replace(/^watcher \(([^)]*)\)/, (_m, x: string) => `${x}, seen by the watcher`)
    .replace(/^manual \(CLI\)/, "started by hand")
    .replace(/^service start \(systemd\)/, "the worker started")
    .replace(/^schedule \(hourly\)/, "the hourly schedule")
    .replace(/^schedule \(daily\)/, "the daily sweep");

/** The path of one view of the log; the newest day, everything, first page is plain /agent. */
function logHref(day: string | undefined, latest: string | undefined, actor: string | undefined, page: number) {
  if ((!day || day === latest) && !actor && page <= 1) return "/agent#log";
  return `/agent/${day ?? latest}/${actor ?? "all"}${page > 1 ? `/p${page}` : ""}#log`;
}

// who or what started a run, in plain words
const starter = (reason: string, actor: string) => {
  const r = reason.replace(/^trigger: /, "");
  if (/^schedule \(hourly\)/.test(r)) return "the hourly schedule";
  if (/^schedule \(daily\)|daily 03/.test(r)) return "the daily sweep";
  if (/^service start/.test(r)) return "the worker, on start";
  if (/^watcher \(/.test(r)) return "the watcher, when the demonstration lock moved";
  if (/^watcher/.test(r)) return "the watcher";
  if (/^manual/.test(r)) return "started by hand";
  if (/^(request|site|api)/.test(r)) return "a request from the site";
  return `the ${(WHO[actor] ?? actor).toLowerCase()}`;
};

export default async function AgentPage({ params }: { params: Promise<{ q?: string[] }> }) {
  const { q: seg = [] } = await params;
  if (seg.length > 3) notFound();
  const slug = (await heroCase())?.slug ?? "jito";
  const [days, health, hb, stats, bench, reg] = await Promise.all([getLogDays(), getHealth(), getHeartbeat(), callStats(), benchFiling(slug).then((b) => b ?? benchFiling("jito")), getRegister()]);
  const [day, second, third] = seg;
  if (day && !days.includes(day)) notFound();
  const runParam = second === "run" ? third : undefined;
  if (second === "run" && !runParam) notFound();
  const actor = second && second !== "run" && second !== "all" ? second : undefined;
  if (actor && !ACTORS.some((x) => x.a === actor)) notFound();
  const pageParam = second !== "run" && third ? (/^p\d{1,3}$/.test(third) ? third.slice(1) : notFound()) : undefined;
  // log subjects are filing slugs; show the issuer's name
  const names: Record<string, string> = Object.fromEntries(reg.rows.map((r) => [r.meta.slug, r.meta.demo ? `${r.meta.issuer} (demonstration)` : r.meta.issuer]));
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
  // a page of runs at a time; a linked entry (#e-N) opens on the page that holds it
  const PER = 8;
  const pages = Math.max(1, Math.ceil(runs.length / PER));
  const want = Number(pageParam);
  const pg = Number.isInteger(want) && want >= 1 && want <= pages ? want : 1;
  const one = runParam ? runs.find((r) => r.id === runParam) : undefined;
  if (runParam && !one) notFound();
  if (Number(pageParam) > pages) notFound();
  const shown = one ? [one] : runs.slice((pg - 1) * PER, pg * PER);
  // a long run shows its newest entries; the whole run is one link away
  const CAP = one ? Infinity : 30;
  const runHref = (id: string) => `/agent/${d}/run/${encodeURIComponent(id)}#log`;
  const pageHref = (n: number) => logHref(d, days[0], actor, n);
  const dayCost = all.reduce(
    (s, e) => ({ credits: s.credits + (e.cost?.credits ?? 0), inT: s.inT + (e.cost?.inputTokens ?? 0), outT: s.outT + (e.cost?.outputTokens ?? 0), lamports: s.lamports + (e.cost?.lamports ?? 0), calls: s.calls + (e.calls?.filter((c) => !c.cached).length ?? 0) }),
    { credits: 0, inT: 0, outT: 0, lamports: 0, calls: 0 },
  );
  const q = (a?: string) => logHref(d, days[0], a, 1);

  return (
    <>
      <section className="page-top">
        <div className="wrap">
          <div className="pg-head solo">
            <div>
              <h1>The agent at work</h1>
              <p className="lede">
                Below is the worker&apos;s last recorded run on one filing, replayed call by call. Under it is the log of everything the agent did, with the reason it acted. Reasons are rule text, never model output.
              </p>
            </div>
          </div>
          <Docket
            className="pg-docket"
            head="The timetable"
            items={[
              { n: hb?.nextHourly ? fmtTimeUtc(hb.nextHourly).replace(/:\d\d UTC$/, "") : "none", label: hb?.nextHourly ? "UTC, next hourly run" : "hourly run scheduled" },
              { n: hb?.nextDaily ? fmtTimeUtc(hb.nextDaily).replace(/:\d\d UTC$/, "") : "none", label: hb?.nextDaily ? "UTC, next daily sweep" : "daily sweep scheduled" },
              { n: fmtInt(health.creditsMonth ?? 0), label: `of ${fmtInt(health.creditsMonthlyShare ?? 60000)} Coingecko credits used this month` },
            ]}
          />
          <div className="agent-awake">
            <Awake initial={hb ? { at: hb.at ?? null, current: hb.current ?? null, lastHourly: hb.lastHourly ?? null, hourlyRunning: hb.hourlyRunning ?? null, nextHourly: hb.nextHourly ?? null } : null} />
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
            {shown.map((r, k) => {
              const calls = r.items.reduce((s, x) => s + (x.e.calls?.filter((c) => !c.cached).length ?? 0), 0);
              // the run is labelled by what started it: a watcher trigger anywhere in it wins over the scheduler's own entries
              const trig = r.items.find((x) => /^trigger: watcher/.test(x.e.reason)) ?? r.items.find((x) => /^trigger: /.test(x.e.reason)) ?? r.items[0];
              const first = trig.e;
              return (
                <details key={r.id} className="run" open={!!one || (pg === 1 && k < 2)}>
                  <summary>
                    <span className="run-t">
                      Run started {fmtTimeUtc(r.at)} ({starter(first.reason, first.actor)})
                    </span>
                    <span className="small soft">
                      {r.items.length} entr{r.items.length === 1 ? "y" : "ies"}, {fmtInt(calls)} call{calls === 1 ? "" : "s"}
                    </span>
                  </summary>
                  <ol className="run-list">
                    {r.items
                      .slice()
                      .reverse()
                      .slice(0, CAP)
                      .map(({ e, i }) => (
                        <li key={i} id={`e-${i}`} className={`le a-${e.actor}`}>
                          <span className="le-time tiny">{e.at.slice(11, 19)}</span>
                          <div className="le-body">
                            <p>
                              <b>{WHO[e.actor] ?? e.actor}</b> {e.action}
                              {e.subject ? <span className="soft">, {names[e.subject] ?? e.subject}</span> : null}.
                            </p>
                            <p className="small soft">Why: {why(e.reason)}.</p>
                            {e.outputs && <p className="small">Result: {e.outputs}</p>}
                            {(e.calls?.length || e.cost?.credits || e.cost?.inputTokens) && (
                              <details className="le-calls">
                                <summary className="small">
                                  {e.calls?.length ?? 0} call{e.calls?.length === 1 ? "" : "s"}
                                  {e.cost?.credits ? `, ${e.cost.credits} credit${e.cost.credits === 1 ? "" : "s"}` : ""}
                                  {e.cost?.inputTokens ? `, ${fmtInt(e.cost.inputTokens)} + ${fmtInt(e.cost.outputTokens ?? 0)} tokens` : ""}
                                  {e.cost?.lamports ? `, ${fmtInt(e.cost.lamports)} lamports` : ""}
                                </summary>
                                <ul>
                                  {(e.calls ?? []).slice(0, 40).map((c, j) => (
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
                                  {(e.calls?.length ?? 0) > 40 ? <li className="tiny soft">and {fmtInt(e.calls!.length - 40)} more in the raw log</li> : null}
                                </ul>
                              </details>
                            )}
                          </div>
                        </li>
                      ))}
                  </ol>
                  {r.items.length > CAP ? (
                    <p className="small run-more">
                      The newest {CAP} of {r.items.length} entries. <Link href={runHref(r.id)}>Show the whole run</Link>
                    </p>
                  ) : null}
                </details>
              );
            })}
            {one ? (
              <p className="small">
                <Link href={pageHref(1)}>Back to every run of {fmtDate(d)}</Link>
              </p>
            ) : null}
            {!one && pages > 1 && (
              <nav className="run-pages" aria-label="Pages of runs">
                <span className="small soft">
                  Runs {(pg - 1) * PER + 1} to {Math.min(runs.length, pg * PER)} of {runs.length} on {fmtDate(d)}
                </span>
                <span className="run-pages-links">
                  {pg > 1 ? (
                    <Link className="btn btn-sm" href={pageHref(pg - 1)}>
                      Newer runs
                    </Link>
                  ) : null}
                  {pg < pages ? (
                    <Link className="btn btn-sm" href={pageHref(pg + 1)}>
                      Older runs
                    </Link>
                  ) : null}
                </span>
              </nav>
            )}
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
                  <Link href={logHref(x, days[0], undefined, 1)}>{fmtDate(x)}</Link>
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
