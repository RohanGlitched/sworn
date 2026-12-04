import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { PageHead } from "@/components/ui/PageHead";
import { Attribution } from "@/components/ui/Attribution";
import { I } from "@/components/ui/Icons";
import { HOW_IT_WORKS } from "@/app/_lib/architecture";
import { Beat } from "@/components/agent/Beat";
import { RunReplay } from "@/components/agent/RunReplay";
import { benchFiling } from "@/app/_lib/site";
import { pickHero } from "@/app/_lib/heropick";
import { getHealth, getHeartbeat, getLog, getLogDays, getRegister } from "@/lib/server/data";
import { callStats } from "@/lib/server/stats";
import { fmtDate, fmtDateTimeUtc, fmtInt, fmtTimeUtc } from "@/lib/core/numbers";
import type { LogEntry } from "@/lib/core/types";

// The log is addressed by path, not query, so every view is a cached page:
//   /agent                         latest day, everything, newest runs
//   /agent/<day>[/<actor>|all[/p<n>]]   a day, one part of the agent, a page of runs
//   /agent/<day>/run/<runId>        one whole run
// The replay's filing (?f=slug) is picked up in the browser, so it never makes the page dynamic.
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
  { a: "watcher", who: "Watcher", what: "follows declared wallets and the demonstration lock" },
  { a: "critic", who: "Critic", what: "a second model call that reviews Changed and Differs rulings after they are published and routes any disagreement to a person; it can't change a verdict" },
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

// what started a run, as the run's title
const starter = (reason: string, actor: string) => {
  const r = reason.replace(/^trigger: /, "");
  if (/^schedule \(hourly\)/.test(r)) return "Hourly run";
  if (/^schedule \(daily\)|daily 03/.test(r)) return "Daily sweep for new filings";
  if (/^service start/.test(r)) return "Worker start";
  if (/^watcher \(/.test(r)) return "Watcher: the demonstration lock moved";
  if (/^watcher/.test(r)) return "Watcher: a declared wallet moved";
  if (/^manual/.test(r)) return "Started by hand";
  if (/^(request|site|api)/.test(r)) return "A request from the site";
  return `${WHO[actor] ?? actor} job`;
};

const KIND: Record<string, string> = { coingecko: "Coingecko", "solana-rpc": "RPC", vertex: "Model", fs: "Store" };
const CALLS_SHOWN = 12;

export default async function AgentPage({ params }: { params: Promise<{ q?: string[] }> }) {
  const { q: seg = [] } = await params;
  if (seg.length > 3) notFound();
  const slug = (await pickHero())?.slug ?? "jito";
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
  const options = reg.rows.filter((r) => r.counts).map((r) => ({ slug: r.meta.slug, issuer: names[r.meta.slug] }));
  const d = day && days.includes(day) ? day : days[0];
  const all = d ? await getLog(d) : [];
  const indexed = all.map((e, i) => ({ e, i }));
  const list = actor ? indexed.filter((x) => x.e.actor === actor) : indexed;
  // group by run, newest run first
  const runs: { id: string; at: string; items: typeof list }[] = [];
  const byId = new Map<string, (typeof runs)[number]>();
  for (const x of list) {
    let g = byId.get(x.e.runId);
    if (!g) {
      g = { id: x.e.runId, at: x.e.at, items: [] };
      byId.set(g.id, g);
      runs.push(g);
    }
    g.items.push(x);
  }
  runs.sort((a, b) => (a.at < b.at ? 1 : -1));
  const PER = 8;
  const pages = Math.max(1, Math.ceil(runs.length / PER));
  const want = Number(pageParam);
  const pg = Number.isInteger(want) && want >= 1 && want <= pages ? want : 1;
  const one = runParam ? runs.find((r) => r.id === runParam) : undefined;
  if (runParam && !one) notFound();
  if (Number(pageParam) > pages) notFound();
  const shown = one ? [one] : runs.slice((pg - 1) * PER, pg * PER);
  // a long run shows its newest entries; the whole run is one link away
  const CAP = one ? Infinity : 24;
  const runHref = (id: string) => `/agent/${d}/run/${encodeURIComponent(id)}#log`;
  const pageHref = (n: number) => logHref(d, days[0], actor, n);
  const dayCost = all.reduce(
    (s, e) => ({ credits: s.credits + (e.cost?.credits ?? 0), inT: s.inT + (e.cost?.inputTokens ?? 0), outT: s.outT + (e.cost?.outputTokens ?? 0), lamports: s.lamports + (e.cost?.lamports ?? 0), calls: s.calls + (e.calls?.filter((c) => !c.cached).length ?? 0) }),
    { credits: 0, inT: 0, outT: 0, lamports: 0, calls: 0 },
  );
  const q = (a?: string) => logHref(d, days[0], a, 1);
  const blocked = health.alarm?.kind === "clerk_blocked";
  const otherAlarm = health.alarm && !blocked ? (health.alarm as { kind: string; message?: string }) : null;
  const fresh = (health.freshness ?? null) as { rule?: string; freshMs?: number; filings?: Record<string, { lastRuledAt?: string | null; behind?: boolean }> } | null;
  const freshRows = reg.rows
    .filter((r) => r.counts && !r.meta.demo)
    .map((r) => {
      const x = fresh?.filings?.[r.meta.slug];
      return { slug: r.meta.slug, issuer: r.meta.issuer, at: (x?.lastRuledAt ?? r.ruledAt ?? null) as string | null, behind: !!x?.behind };
    })
    .sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));
  const freshRule = fresh?.rule ?? "A filing is re-ruled when its last ruling is more than 2 hours old or was made under an older rule version, oldest first. A move in a declared wallet re-rules the claim that names it at once.";
  const share = health.creditsMonthlyShare ?? 60000;
  const used = health.creditsMonth ?? 0;

  return (
    <>
      <PageHead
        variant="feature"
        kicker="Agent console"
        title="The agent at work"
        aside={
          hb?.lastHourly?.ms ? (
            <>
              <b>{Math.max(1, Math.round(hb.lastHourly.ms / 60000))} min</b>
              <span>for the last full pass{hb.lastHourly.filings ? ` over ${hb.lastHourly.filings} filings` : ""}; each hour's run starts at five past</span>
            </>
          ) : undefined
        }
        lede={"Sworn's agent runs on its own worker: it reads filings, rules each claim it finds and seals the result. Its last run on one filing is below, call by call, then the log of every job with the reason it ran. Reasons are rule text, never model output. " + HOW_IT_WORKS}
        side={
          <>
            <Link className="btn btn-sm btn-ghost" href="#log">
              <I name="log" />
              Read the log
            </Link>
            <Link className="btn btn-sm btn-ghost" href="/docs">
              <I name="book" />
              How it works
            </Link>
          </>
        }
      />

      <section className="pg-band">
        <div className="wrap">
          {blocked ? (
            <div className="ag-banner" role="status">
              <I name="clock" />
              <p>
                <b>Daily sweep blocked:</b> the filings host shows a bot check, so Sworn is not reading new filings. Existing filings are still re-checked hourly.
              </p>
            </div>
          ) : null}
          {otherAlarm && /^(mainnet_watcher_down|hourly_missed|hourly_late|hourly_overrunning|filing_stale)$/.test(otherAlarm.kind) ? (
            <div className="ag-banner" role="status">
              <I name="clock" />
              <p>{otherAlarm.message ?? "The worker has raised an alarm and is catching up."}</p>
            </div>
          ) : null}
          <div className="ag-top">
            <Beat initial={(hb ? { ...hb, host: undefined } : hb) as never} names={names} blocked={blocked} mainnet={health.mainnetWatcher ?? null} />
            <dl className="ag-tiles">
              <div>
                <dt>Next hourly run</dt>
                <dd>{hb?.nextHourly ? fmtTimeUtc(hb.nextHourly).replace(/:\d\d UTC$/, "") : "None"}</dd>
                <dd className="sub"><span>UTC, re-rules filings that are due</span></dd>
              </div>
              <div>
                <dt>Next daily sweep</dt>
                <dd>{hb?.nextDaily ? fmtTimeUtc(hb.nextDaily).replace(/:\d\d UTC$/, "") : "None"}</dd>
                <dd className="sub"><span>{blocked ? "UTC, blocked by a bot check" : "UTC, looks for new filings"}</span></dd>
              </div>
              <div>
                <dt>Coingecko credits this month</dt>
                <dd>{fmtInt(used)}</dd>
                <dd className="sub">
                  <span className="ag-meter" role="img" aria-label={`${fmtInt(used)} of ${fmtInt(share)}`}>
                    <i style={{ width: `${Math.min(100, (used / share) * 100).toFixed(1)}%` }} />
                  </span>
                  <span>of a {fmtInt(share)} cap</span>
                </dd>
              </div>
              <div>
                <dt>Log entries on {d ? fmtDate(d) : "record"}</dt>
                <dd>{fmtInt(all.length)}</dd>
                <dd className="sub"><span>{fmtInt(dayCost.calls)} calls, cache hits not counted</span></dd>
              </div>
            </dl>
          </div>
          <div className="ag-fresh" id="freshness">
            <div className="pg-h3">
              <h2>How fresh each ruling is</h2>
              <p>{freshRule}</p>
            </div>
            <details className="panel ag-fresh-t">
              <summary>
                <I name="chev" className="ag-chev" />
                Last ruled, per filing <em>{freshRows.length} filings, oldest first</em>
              </summary>
              <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Last ruled, per filing">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Filing</th>
                      <th>Last ruled</th>
                      <th>Rule version</th>
                    </tr>
                  </thead>
                  <tbody>
                    {freshRows.map((r) => (
                      <tr key={r.slug}>
                        <td>
                          <Link href={`/filings/${r.slug}`}>{r.issuer}</Link>
                        </td>
                        <td>{r.at ? fmtDateTimeUtc(r.at) : "Not yet"}</td>
                        <td>{r.behind ? "Older rules, due" : "Current"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </div>
          {bench ? (
            <div className="ag-replay-wrap" id="replay">
              <div className="pg-h3">
                <h2>The last run on one filing</h2>
                <p>Each ruling with the calls behind it and their recorded times. Pick another filing, or replay the run.</p>
              </div>
              <RunReplay initial={bench} options={options} />
              <Attribution />
            </div>
          ) : null}
        </div>
      </section>

      <section className="pg-sec" id="log" aria-labelledby="log-h">
        <div className="wrap">
          <div className="pg-h2">
            <h2 id="log-h">What the agent did and why</h2>
            <p>
              {d
                ? `${fmtInt(all.length)} entries on ${fmtDate(d)}, grouped by run. ${fmtInt(dayCost.calls)} calls that day, ${fmtInt(dayCost.credits)} Coingecko credits, ${fmtInt(dayCost.inT + dayCost.outT)} model tokens and ${fmtInt(dayCost.lamports)} lamports in devnet fees.`
                : "No entries yet."}
            </p>
          </div>

          <div className="ag-bar">
            <nav className="pg-filters" aria-label="Show one part of the agent">
              <Link href={q()} aria-current={!actor ? "page" : undefined}>
                Everything <em>{all.length}</em>
              </Link>
              {ACTORS.map((x) => {
                const n = all.filter((e) => e.actor === x.a).length;
                return n ? (
                  <Link key={x.a} href={q(x.a)} aria-current={actor === x.a ? "page" : undefined} title={x.what}>
                    {x.who} <em>{n}</em>
                  </Link>
                ) : null;
              })}
            </nav>
            {days.length > 1 ? (
              <nav className="pg-filters ag-days" aria-label="Days on record">
                {days.slice(0, 7).map((x) => (
                  <Link key={x} href={logHref(x, days[0], actor, 1)} aria-current={x === d ? "page" : undefined}>
                    {fmtDate(x).replace(/ \d{4}$/, "")}
                  </Link>
                ))}
              </nav>
            ) : null}
          </div>

          {one ? (
            <p className="ag-one">
              <Link className="tlink" href={pageHref(1)}>
                <I name="arrow" /> Every run of {fmtDate(d)}
              </Link>
              <span>One whole run, {one.items.length} entries.</span>
            </p>
          ) : null}

          <div className="panel ag-runs">
            {runs.length === 0 ? (
              <div className="empty">
                <b>Nothing from this part of the agent on {fmtDate(d)}</b>
                Every entry carries its trigger: a schedule, the watcher, a request from the site, or a run started by hand.
              </div>
            ) : null}
            {shown.map((r, k) => {
              const calls = r.items.reduce((s, x) => s + (x.e.calls?.filter((c) => !c.cached).length ?? 0), 0);
              const credits = r.items.reduce((s, x) => s + (x.e.cost?.credits ?? 0), 0);
              // the run is labelled by what started it: a watcher trigger anywhere in it wins over the scheduler's own entries
              const trig = r.items.find((x) => /^trigger: watcher/.test(x.e.reason)) ?? r.items.find((x) => /^trigger: /.test(x.e.reason)) ?? r.items[0];
              const first = trig.e;
              const who = [...new Set(r.items.map((x) => x.e.actor))];
              return (
                <details key={r.id} className="ag-run" open={!!one || (pg === 1 && k < 2)}>
                  <summary>
                    <I name="chev" className="ag-chev" />
                    <span className="ag-rt mono">{r.at.slice(11, 16)}</span>
                    <span className="ag-rs">
                      <b>{starter(first.reason, first.actor)}</b>
                      <span className="ag-who">{who.map((a) => WHO[a] ?? a).join(", ")}</span>
                    </span>
                    <span className="ag-rm">
                      {r.items.length} entr{r.items.length === 1 ? "y" : "ies"}
                      {calls ? (
                        <span>
                          {fmtInt(calls)} call{calls === 1 ? "" : "s"}
                          {credits ? `, ${fmtInt(credits)} credit${credits === 1 ? "" : "s"}` : ""}
                        </span>
                      ) : null}
                    </span>
                  </summary>
                  <ol className="ag-entries">
                    {r.items
                      .slice()
                      .reverse()
                      .slice(0, CAP)
                      .map(({ e, i }) => {
                        const live = (e.calls ?? []).filter((c) => !c.cached).length;
                        return (
                          <li key={i} id={`e-${i}`} className="ag-e">
                            <span className="ag-et mono">{e.at.slice(11, 19)}</span>
                            <span className={`ag-actor a-${e.actor}`}>{WHO[e.actor] ?? e.actor}</span>
                            <div className="ag-eb">
                              <p className="ag-what">
                                {e.action}
                                {e.subject ? <span>, {names[e.subject] ?? e.subject}</span> : null}
                              </p>
                              <p className="ag-why">Why: {why(e.reason)}</p>
                              {e.outputs ? <p className="ag-out">{e.outputs}</p> : null}
                              {e.calls?.length || e.cost?.credits || e.cost?.inputTokens ? (
                                <details className="ag-calls">
                                  <summary>
                                    {e.calls?.length ?? 0} call{e.calls?.length === 1 ? "" : "s"}
                                    {e.calls?.length && live !== e.calls.length ? ` (${e.calls.length - live} from cache)` : ""}
                                    {e.cost?.credits ? `, ${e.cost.credits} credit${e.cost.credits === 1 ? "" : "s"}` : ""}
                                    {e.cost?.inputTokens ? `, ${fmtInt(e.cost.inputTokens)} + ${fmtInt(e.cost.outputTokens ?? 0)} tokens` : ""}
                                    {e.cost?.lamports ? `, ${fmtInt(e.cost.lamports)} lamports` : ""}
                                  </summary>
                                  {e.calls?.length ? (
                                    <ul className="ag-ct">
                                      {e.calls.slice(0, one ? 200 : CALLS_SHOWN).map((c, j) => (
                                        <li key={j}>
                                          <span className={`k k-${c.kind}`}>{KIND[c.kind] ?? c.kind}</span>
                                          <code>{c.what}</code>
                                          <span className="st">{c.cached ? "cache" : (c.status ?? "")}</span>
                                          <span className="ms">{typeof c.ms === "number" ? `${fmtInt(c.ms)} ms` : ""}</span>
                                        </li>
                                      ))}
                                      {e.calls.length > (one ? 200 : CALLS_SHOWN) ? (
                                        <li className="more">
                                          {one ? (
                                            `and ${fmtInt(e.calls.length - 200)} more in the raw log`
                                          ) : (
                                            <Link href={runHref(r.id)}>and {fmtInt(e.calls.length - CALLS_SHOWN)} more in the whole run</Link>
                                          )}
                                        </li>
                                      ) : null}
                                    </ul>
                                  ) : null}
                                </details>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                  </ol>
                  <div className="ag-run-foot">
                    <span className="mono">{r.id}</span>
                    {r.items.length > CAP ? <span>The newest {CAP} of {r.items.length} entries.</span> : null}
                    {!one ? (
                      <Link className="tlink" href={runHref(r.id)}>
                        Open the whole run <I name="arrow" />
                      </Link>
                    ) : null}
                  </div>
                </details>
              );
            })}
          </div>

          {!one && pages > 1 ? (
            <nav className="pg-pager" aria-label="Pages of runs">
              <span>
                Runs {(pg - 1) * PER + 1} to {Math.min(runs.length, pg * PER)} of {runs.length} on {fmtDate(d)}
              </span>
              <span className="pg-pager-l">
                {pg > 1 ? (
                  <Link className="btn btn-sm btn-ghost" href={pageHref(pg - 1)}>
                    Newer runs
                  </Link>
                ) : null}
                {pg < pages ? (
                  <Link className="btn btn-sm btn-ghost" href={pageHref(pg + 1)}>
                    Older runs
                  </Link>
                ) : null}
              </span>
            </nav>
          ) : null}
        </div>
      </section>

      <section className="pg-sec" aria-labelledby="calls-h">
        <div className="wrap">
          <div className="pg-h2">
            <h2 id="calls-h">Every call so far</h2>
            <p>
              Across {stats.days.length} day{stats.days.length === 1 ? "" : "s"} of log: {fmtInt(stats.rows.reduce((s, r) => s + r.calls, 0))} calls, {fmtInt(stats.credits)} Coingecko credits, {fmtInt(stats.tokens.i + stats.tokens.o)} model tokens. Last heartbeat {hb?.at ? fmtDateTimeUtc(hb.at) : "none yet"}.
            </p>
          </div>
          <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Calls by endpoint">
            <table className="tbl ag-calltbl">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Endpoint or method</th>
                  <th className="n">Calls</th>
                  <th className="n">Cache hits</th>
                  <th className="n">Credits</th>
                </tr>
              </thead>
              <tbody>
                {stats.rows.map((r) => (
                  <tr key={r.kind + r.endpoint}>
                    <td>{KIND[r.kind] ?? r.kind}</td>
                    <td>
                      <code>{r.endpoint}</code>
                    </td>
                    <td className="n">{fmtInt(r.calls)}</td>
                    <td className="n">{fmtInt(r.cached)}</td>
                    <td className="n">{r.credits ? fmtInt(r.credits) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pg-attrib">
            <Attribution />
          </div>
        </div>
      </section>
    </>
  );
}
