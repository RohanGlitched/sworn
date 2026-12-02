import Link from "next/link";
import type { Metadata } from "next";
import { VERIFIERS } from "@/lib/core/verifiers";
import { PROMPT_VERSION } from "@/lib/extract/prompt";
import { getEval, getHealth, getIndex, getRulings } from "@/lib/server/data";
import { callStats } from "@/lib/server/stats";
import { Stamp } from "@/components/Stamp";
import { Attribution } from "@/components/Attribution";
import { fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import { VERDICT_LONG } from "@/lib/view/ui";
import type { Ruling, Verdict } from "@/lib/core/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "The rules of the register", description: "How Sworn reads a filing, rules each claim, keeps evidence, seals rulings and where it stops." };

const RULES = [
  { id: "rule-1", n: "1", t: "What a claim is" },
  { id: "rule-2", n: "2", t: "How a claim is extracted" },
  { id: "rule-3", n: "3", t: "How a verdict is reached" },
  { id: "verifiers", n: "4", t: "The verifier schedule" },
  { id: "rule-5", n: "5", t: "Exhibits" },
  { id: "rule-6", n: "6", t: "Seals on Solana" },
  { id: "rule-7", n: "7", t: "Notices" },
  { id: "sources", n: "8", t: "Data sources" },
  { id: "reply", n: "9", t: "Right of reply" },
  { id: "limits", n: "10", t: "What Sworn cannot swear to" },
  { id: "eval", n: "11", t: "How the reader is evaluated" },
  { id: "api", n: "12", t: "Interfaces for agents" },
];

const VERDICTS: { v: Verdict; when: string }[] = [
  { v: "holds", when: "The chain or Coingecko shows what the filing says, within the stated tolerance." },
  { v: "differs", when: "The data shows something else. The ruling states both values and the size of the gap, and asks the issuer to explain." },
  { v: "breached", when: "A commitment (a lock, a schedule) was broken by a transaction after the filing." },
  { v: "changed", when: "The claim was true when filed, and the chain has moved since. Recorded, not accused." },
  { v: "doesnt_add_up", when: "The filing's own numbers contradict each other: rows that don't sum, percentages that don't match amounts." },
  { v: "cant_check", when: "No public data can settle the claim. The ruling says what would settle it." },
];

export default async function DocsPage() {
  const [index, health, stats, ev] = await Promise.all([getIndex(), getHealth(), callStats(), getEval()]);
  const sets = await Promise.all(index.map((m) => getRulings(m.filingId)));
  const byRule: Record<string, (Ruling & { issuer: string })[]> = {};
  sets.forEach((s, i) => s?.rulings.forEach((r) => (byRule[r.rule] ??= []).push({ ...r, issuer: index[i].issuer })));
  const families = Array.from(new Set(VERIFIERS.map((v) => v.family)));
  const cg = stats.rows.filter((r) => r.kind === "coingecko");
  const rpc = stats.rows.filter((r) => r.kind === "solana-rpc");

  return (
    <section className="section" style={{ paddingTop: 40 }}>
      <div className="wrap">
        <h1>The rules of the register</h1>
        <p className="lede" style={{ marginTop: 8, marginBottom: 32 }}>
          How Sworn reads a filing, rules each claim, keeps its evidence and seals it. Rules are numbered, and every ruling names the verifier code and version that made it, so you can check any verdict against its rule.
        </p>
        <div className="docs-layout">
          <div className="toc-wrap">
            <nav className="paper" style={{ padding: "16px 20px" }} aria-label="Rules">
              <ol className="toc">
                {RULES.map((r) => (
                  <li key={r.id}>
                    <a href={`#${r.id}`}>
                      <span>Rule {r.n}</span>
                      {r.t}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </div>
          <div>
            <article className="paper paper-pad rule-sheet" id="rule-1">
              <h2>Rule 1. What a claim is</h2>
              <p>A claim is one statement in a filing that the chain or a market data source could prove or disprove: a mint address, a supply figure, a declared wallet and what it holds, an allocation table, a lock, a market-maker loan, a buyback, a multisig threshold.</p>
              <p>1.1 A claim keeps the exact words it came from. The quote, not a paraphrase, is what gets ruled.</p>
              <p>1.2 Template text written by the filing standard (instructions and definitions) is never a claim. It is detected by appearing word for word in two or more filings.</p>
              <p>1.3 A statement about the future (&ldquo;will vest monthly&rdquo;) is a commitment. It is ruled when the date it names has passed, or when a transaction breaks it.</p>
            </article>

            <article className="paper paper-pad rule-sheet" id="rule-2">
              <h2>Rule 2. How a claim is extracted</h2>
              <p>2.1 The reader is Gemini 3.5 Flash on Google Cloud Vertex AI, temperature 0, with a fixed prompt (version {PROMPT_VERSION}) and a JSON schema. It lists claims; it never rules them.</p>
              <p>2.2 The guard is code. It strikes a claim when any check fails:</p>
              <ul className="small">
                <li>G1: the quote is in the filing, word for word (spacing and case aside), in the section cited.</li>
                <li>G2: every number and date the reader extracted is written in the quote.</li>
                <li>G3: every address is a valid 32-byte Solana address written in the quote.</li>
                <li>G4: an omission sweep finds addresses the reader skipped and adds them as rules-only claims.</li>
                <li>G5: the claim type fits its words: a dollar figure is never a token amount, and a share of supply is never a total.</li>
              </ul>
              <p>2.3 Struck claims are listed on each ruling page with the check that failed. They are never ruled.</p>
            </article>

            <article className="paper paper-pad rule-sheet" id="rule-3">
              <h2>Rule 3. How a verdict is reached</h2>
              <p>3.1 Each claim type is routed to one verifier in the schedule (Rule 4). The verifier is a fixed function with a version number and a stated tolerance. It reads only through recorded calls.</p>
              <p>3.2 There are six verdicts:</p>
              <table className="table stack" style={{ marginTop: 6 }}>
                <tbody>
                  {VERDICTS.map((x) => (
                    <tr key={x.v}>
                      <td style={{ width: 170 }}>
                        <Stamp verdict={x.v} id={"doc-" + x.v} small />
                      </td>
                      <td>{x.when}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p style={{ marginTop: 12 }}>3.3 A source that fails during a run never turns a ruling into a blank. The last good ruling stays, marked &ldquo;not checked now&rdquo; with its age.</p>
              <p>3.4 Every ruling names the slot or the time of the data it read. Rulings never say &ldquo;today&rdquo;.</p>
            </article>

            <article className="paper paper-pad rule-sheet" id="verifiers">
              <h2>Rule 4. The verifier schedule</h2>
              <p>Each verifier as a form: its code, what it checks, the exact calls, its tolerance, and where it was applied in the current register.</p>
              {families.map((fam) => (
                <div key={fam} style={{ marginTop: 22 }}>
                  <h3>{fam}</h3>
                  {VERIFIERS.filter((v) => v.family === fam).map((v) => {
                    const applied = byRule[v.code] ?? [];
                    const counts: Partial<Record<Verdict, number>> = {};
                    for (const r of applied) counts[r.verdict] = (counts[r.verdict] ?? 0) + 1;
                    return (
                      <div key={v.code} id={v.code} style={{ borderTop: "1px solid var(--hair)", padding: "14px 0", scrollMarginTop: 16 }}>
                        <div style={{ display: "flex", gap: 12, alignItems: "baseline", flexWrap: "wrap" }}>
                          <strong className="num">{v.code}</strong>
                          <span style={{ fontWeight: 600 }}>{v.title}</span>
                          <span className="pill">v{v.version}</span>
                        </div>
                        <p className="small" style={{ margin: "6px 0" }}>
                          {v.rule}
                        </p>
                        <div className="small soft">Tolerance: {v.tolerance}</div>
                        <ul className="tiny" style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                          {v.sources.map((s) => (
                            <li key={s}>
                              <code className="code" style={{ fontSize: 12.5 }}>
                                {s}
                              </code>
                            </li>
                          ))}
                        </ul>
                        <div className="applied">
                          {applied.length
                            ? `Applied in ${applied.length} live ruling${applied.length === 1 ? "" : "s"}: ${(Object.entries(counts) as [Verdict, number][]).map(([k, n]) => `${n} ${VERDICT_LONG[k]}`).join(", ")}. Issuers: ${Array.from(new Set(applied.map((r) => r.issuer))).slice(0, 8).join(", ")}.`
                            : "Not applied in the current register: no filing makes this kind of claim yet."}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </article>

            <article className="paper paper-pad rule-sheet" id="rule-5">
              <h2>Rule 5. Exhibits</h2>
              <p>5.1 Every call a verifier makes becomes an exhibit: the key-free URL or the RPC method and parameters, HTTP status, time in milliseconds, slot, a short excerpt of the response and the sha256 of the full response body.</p>
              <p>5.2 Exhibits are lettered in one sequence per ruling page, in document order (Exhibit A, B, C). The calls inside an exhibit are numbered A.1, A.2.</p>
              <p>5.3 Any reader can repeat a call. Coingecko calls need your own API key; Sworn never shows its own.</p>
            </article>

            <article className="paper paper-pad rule-sheet" id="rule-6">
              <h2>Rule 6. Seals on Solana</h2>
              <p>6.1 A ruling&apos;s hash is the sha256 of its canonical JSON (keys sorted, no whitespace) without the hash field.</p>
              <p>6.2 When rulings change (hourly, once the worker runs on its schedule), the notary builds a Merkle tree over all ruling hashes (leaf = sha256(&ldquo;leaf:&rdquo; + hash), node = sha256(&ldquo;node:&rdquo; + left + right), an odd node carried up) and writes one memo with the Solana Memo program:</p>
              <pre className="code">sworn:v1:root:&lt;merkle root&gt;:&lt;count&gt;:&lt;epoch hour&gt;</pre>
              <p style={{ marginTop: 10 }}>6.3 In this first phase, seals are written to Solana devnet. Mainnet seals need the operator&apos;s approval and a funded notary.</p>
              <p>6.4 &ldquo;Verify in your browser&rdquo; recomputes the hashes and the root with your browser&apos;s own crypto and reads the memo from devnet RPC directly.</p>
            </article>

            <article className="paper paper-pad rule-sheet" id="rule-7">
              <h2>Rule 7. Notices</h2>
              <p>7.1 A notice is filed for every ruling of Differs, Breached, Doesn&apos;t add up, or Changed since filing. Holds and Can&apos;t check rulings make no notice.</p>
              <p>7.2 Notice text comes from a fixed template, in plain ASCII, at most 270 characters for X.</p>
              <p>7.3 A notice about a real issuer is checked by hand before it is posted anywhere outside the register.</p>
            </article>

            <article className="paper paper-pad rule-sheet" id="sources">
              <h2>Rule 8. Data sources</h2>
              <p>
                Coingecko&apos;s Pro API (market and on-chain endpoints) and Solana mainnet RPC. Calls go through a gate (at most 4 Coingecko calls in flight, 150 ms apart), back off on 429 and 5xx, time out at 8 s, and are cached per endpoint. Worker heartbeat: {health.at ? fmtDateTimeUtc(health.at) : "none yet"}.
              </p>
              <table className="table" style={{ marginTop: 10 }}>
                <thead>
                  <tr>
                    <th>Coingecko endpoint</th>
                    <th className="r">Calls</th>
                    <th className="r">Credits</th>
                    <th>Last call</th>
                  </tr>
                </thead>
                <tbody>
                  {cg.map((r) => (
                    <tr key={r.endpoint}>
                      <td className="code" style={{ fontSize: 12.5, overflowWrap: "anywhere" }}>{r.endpoint}</td>
                      <td className="r num">{fmtInt(r.calls)}</td>
                      <td className="r num">{fmtInt(r.credits)}</td>
                      <td className="tiny">
                        {r.last ? fmtDateTimeUtc(r.last) : ""} {r.lastStatus ? `(HTTP ${r.lastStatus})` : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <table className="table" style={{ marginTop: 16 }}>
                <thead>
                  <tr>
                    <th>Solana RPC method</th>
                    <th className="r">Calls</th>
                    <th>Used for</th>
                  </tr>
                </thead>
                <tbody>
                  {rpc.map((r) => (
                    <tr key={r.endpoint}>
                      <td className="code" style={{ fontSize: 12.5 }}>{r.endpoint}</td>
                      <td className="r num">{fmtInt(r.calls)}</td>
                      <td className="small">
                        {{ getAccountInfo: "mint supply and authorities, account owners, Squads multisigs", getTokenAccountsByOwner: "what a declared wallet holds", getSignaturesForAddress: "when a token account last moved", getTransaction: "how much moved, and to whom" }[r.endpoint] ?? ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ marginTop: 12 }}>
                <Attribution />
              </div>
            </article>

            <article className="paper paper-pad rule-sheet" id="reply">
              <h2>Rule 9. Right of reply</h2>
              <p>9.1 An issuer named in a notice may reply. The reply is a memo transaction signed by the very wallet the notice is about (or executed by its Squads vault), carrying the hash of the reply text. No email can prove that.</p>
              <p>9.2 A reply is published next to the notice. It never changes the ruling; only the chain can.</p>
              <p className="small soft">The signing action ships with the next build. <Link href="/about#reply">How to reply until then</Link>.</p>
            </article>

            <article className="paper paper-pad rule-sheet" id="limits">
              <h2>Rule 10. What Sworn cannot swear to</h2>
              <ul>
                <li>10.1 Movements, not reasons. An empty wallet may have a good explanation; a ruling asks, it does not accuse.</li>
                <li>10.2 Off-chain facts: contracts, legal entities, market-maker terms without a declared wallet.</li>
                <li>10.3 Who holds the keys of a multisig. Sworn reads the threshold and the voters only.</li>
                <li>10.4 Indexing lag. Coingecko&apos;s on-chain data can trail the chain; RPC is the reference when they disagree, and both are shown.</li>
                <li>10.5 Tolerance choices. Each verifier publishes its tolerance; a different one could change a ruling.</li>
                <li>10.6 Claims the reader missed. They are not ruled at all. See Rule 11 for how many.</li>
                <li>10.7 Coingecko&apos;s total supply can lag burns. When it disagrees with the chain, the ruling says so and uses the chain.</li>
              </ul>
            </article>

            <article className="paper paper-pad rule-sheet" id="eval">
              <h2>Rule 11. How the reader is evaluated</h2>
              <p>{ev?.note}</p>
              <p>
                First run, unedited: <strong>{ev?.totals?.found ?? 0}</strong> of <strong>{ev?.totals?.labelled ?? 0}</strong> labelled claims found ({Math.round((ev?.totals?.recall ?? 0) * 100)}%).
              </p>
              <table className="table stack">
                <thead>
                  <tr>
                    <th>Label</th>
                    <th>Filing</th>
                    <th>What</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {(ev?.filings ?? []).flatMap((f: any) =>
                    f.rows.map((r: any) => (
                      <tr key={f.slug + r.id}>
                        <td className="num" data-k="Label">{r.id}</td>
                        <td data-k="Filing">{f.slug}</td>
                        <td className="small" data-k="What">{r.what}</td>
                        <td className="small" data-k="Result" style={{ color: r.result === "missed" ? "var(--redline)" : undefined }}>
                          {r.result}
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </article>

            <article className="paper paper-pad rule-sheet" id="api">
              <h2>Rule 12. Interfaces for agents</h2>
              <h3 style={{ marginTop: 6 }}>Live now</h3>
              <table className="table">
                <tbody>
                  {[
                    ["GET /api/rulings", "Every filing with its verdict counts."],
                    ["GET /api/rulings/{slug}", "One filing's rulings with exhibits, hashes and the Merkle proof of each."],
                    ["GET /api/notices", "Every notice, newest first."],
                    ["GET /api/seal", "The latest seal: root, leaves, memo and devnet transaction."],
                    ["GET /api/health", "Worker heartbeat and credits used."],
                    ["POST /api/rerun", "Re-run one claim now. Body: {\"slug\": \"jito\", \"claimId\": \"withheld-claim\"}. Capped per address and per day."],
                    ["GET /api/hero", "Server-sent events: the six landing-page claims ruled live."],
                  ].map(([a, b]) => (
                    <tr key={a}>
                      <td className="code" style={{ fontSize: 13, whiteSpace: "nowrap" }}>{a}</td>
                      <td className="small">{b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3 style={{ marginTop: 20 }}>Planned for the next build (not live)</h3>
              <p className="small">An MCP server at /api/mcp with tools list_filings, get_ruling, get_claim, get_notices, check_wallet and explain_verdict; and a paid ruling bundle over x402 at $0.01 in USDC on Solana.</p>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
