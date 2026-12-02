import Link from "next/link";
import type { Metadata } from "next";
import { getHealth, getLog, getLogDays } from "@/lib/server/data";
import { callStats } from "@/lib/server/stats";
import { fmtDate, fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import type { LogEntry } from "@/lib/core/types";
import { Attribution } from "@/components/Attribution";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Agent log", description: "What the agent did and why: every job, its reason, every call it made and what it cost." };

const ACTORS: { a: LogEntry["actor"]; what: string }[] = [
  { a: "clerk", what: "stores filings" },
  { a: "reader", what: "lists claims (model)" },
  { a: "guard", what: "strikes bad claims (code)" },
  { a: "examiner", what: "rules claims (code)" },
  { a: "watcher", what: "watches the demo lock" },
  { a: "scheduler", what: "runs the schedule" },
  { a: "notary", what: "seals on Solana" },
  { a: "crier", what: "files notices" },
];

export default async function AgentPage({ searchParams }: { searchParams: Promise<{ actor?: string; day?: string }> }) {
  const { actor, day } = await searchParams;
  const days = await getLogDays();
  const d = day && days.includes(day) ? day : days[0];
  const all = await getLog(d);
  const indexed = all.map((e, i) => ({ e, i }));
  const list = (actor ? indexed.filter((x) => x.e.actor === actor) : indexed).slice().reverse();
  const [health, stats] = await Promise.all([getHealth(), callStats()]);
  const dayCost = all.reduce(
    (s, e) => ({ credits: s.credits + (e.cost?.credits ?? 0), inT: s.inT + (e.cost?.inputTokens ?? 0), outT: s.outT + (e.cost?.outputTokens ?? 0), lamports: s.lamports + (e.cost?.lamports ?? 0), calls: s.calls + (e.calls?.filter((c) => !c.cached).length ?? 0) }),
    { credits: 0, inT: 0, outT: 0, lamports: 0, calls: 0 },
  );
  const q = (a?: string) => `/agent?${new URLSearchParams({ ...(a ? { actor: a } : {}), ...(day ? { day } : {}) }).toString()}`;
  return (
    <section className="section" style={{ paddingTop: 40 }}>
      <div className="wrap">
        <h1>What the agent did and why</h1>
        <p className="lede" style={{ marginTop: 8 }}>
          Every job writes an entry: when, which part of the agent, what it did, the rule or trigger that made it act, every call with its status and response hash, and what it cost. Reasons are rule text, never model output.
        </p>

        <div className="figures" style={{ marginTop: 20 }}>
          <div>
            <div className="n num">{fmtInt(all.length)}</div>
            <div className="l">entries on {fmtDate(d)}</div>
          </div>
          <div>
            <div className="n num">{fmtInt(dayCost.calls)}</div>
            <div className="l">calls made (cache hits not counted)</div>
          </div>
          <div>
            <div className="n num">{fmtInt(dayCost.credits)}</div>
            <div className="l">Coingecko credits</div>
          </div>
          <div>
            <div className="n num">{fmtInt(dayCost.inT + dayCost.outT)}</div>
            <div className="l">
              model tokens ({fmtInt(dayCost.inT)} in, {fmtInt(dayCost.outT)} out)
            </div>
          </div>
        </div>
        <p className="small soft" style={{ marginTop: 10 }}>
          Devnet fees paid by the notary: {fmtInt(dayCost.lamports)} lamports. Worker heartbeat {health.at ? fmtDateTimeUtc(health.at) : "none yet"}, credits this month {fmtInt(health.creditsMonth ?? 0)} of a {fmtInt(health.creditsMonthlyShare ?? 60000)} share.
        </p>

        <nav className="filters" aria-label="Filter by part of the agent">
          <Link href={q()} className="btn small" aria-current={!actor ? "page" : undefined} style={!actor ? { background: "var(--ink)", color: "var(--blueback)" } : undefined}>
            Everything
          </Link>
          {ACTORS.map((x) => {
            const n = all.filter((e) => e.actor === x.a).length;
            return (
              <Link key={x.a} href={q(x.a)} className="btn small" aria-current={actor === x.a ? "page" : undefined} style={actor === x.a ? { background: "var(--ink)", color: "var(--blueback)" } : undefined}>
                {x.a[0].toUpperCase() + x.a.slice(1)} ({n})
              </Link>
            );
          })}
        </nav>

        <div className="paper paper-pad">
          {list.length === 0 && <p>No entries for this part of the agent on {fmtDate(d)}. Every entry carries its trigger: a schedule, the watcher, a request from the site, or a run started by hand.</p>}
          {list.map(({ e, i }) => (
            <div className="log-entry" key={i} id={`e-${i}`}>
              <div className="num soft">{e.at.slice(11, 19)}</div>
              <div className="actor">{e.actor[0].toUpperCase() + e.actor.slice(1)}</div>
              <div>
                <div>
                  <strong style={{ fontWeight: 600 }}>{e.action}</strong>
                  {e.subject ? <span className="soft"> ({e.subject})</span> : null}
                </div>
                <div className="soft">Why: {e.reason}</div>
                {e.outputs && <div>Result: {e.outputs}</div>}
                {(e.calls?.length || e.cost?.credits || e.cost?.inputTokens) && (
                  <details>
                    <summary>
                      {e.calls?.length ?? 0} call{e.calls?.length === 1 ? "" : "s"}
                      {e.cost?.credits ? `, ${e.cost.credits} credits` : ""}
                      {e.cost?.inputTokens ? `, ${fmtInt(e.cost.inputTokens)} + ${fmtInt(e.cost.outputTokens ?? 0)} tokens` : ""}
                      {e.cost?.lamports ? `, ${fmtInt(e.cost.lamports)} lamports` : ""}
                    </summary>
                    <table className="table" style={{ marginTop: 6 }}>
                      <tbody>
                        {(e.calls ?? []).map((c, j) => (
                          <tr key={j}>
                            <td className="code" style={{ fontSize: 12.5, overflowWrap: "anywhere" }}>
                              {c.kind === "coingecko" ? "Coingecko " : c.kind === "solana-rpc" ? "RPC " : c.kind === "vertex" ? "Model " : ""}
                              {c.what}
                            </td>
                            <td className="r num tiny" style={{ whiteSpace: "nowrap" }}>
                              {c.cached ? "cache" : c.status ?? ""} {typeof c.ms === "number" ? `${c.ms} ms` : ""}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="grid-2" style={{ marginTop: 56 }}>
          <div>
            <h2>Days on record</h2>
            <ul className="docket" style={{ marginTop: 8 }}>
              {days.slice(0, 7).map((x) => (
                <li key={x} style={{ padding: "10px 0" }}>
                  <Link href={`/agent?day=${x}`}>{fmtDate(x)}</Link>
                  {x === d ? <span className="soft small"> (shown)</span> : null}
                </li>
              ))}
            </ul>
            <p className="small soft">
              The raw log is plain JSON lines, one file per UTC day, published with the register.
            </p>
          </div>
          <div>
            <h2>Every call so far</h2>
            <table className="table" style={{ marginTop: 8 }}>
              <thead>
                <tr>
                  <th>Source</th>
                  <th className="r">Calls</th>
                  <th className="r">Cache hits</th>
                </tr>
              </thead>
              <tbody>
                {stats.rows.map((r) => (
                  <tr key={r.kind + r.endpoint}>
                    <td className="code" style={{ fontSize: 12.5, overflowWrap: "anywhere" }}>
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
        </div>
        <Attribution />
      </div>
    </section>
  );
}
