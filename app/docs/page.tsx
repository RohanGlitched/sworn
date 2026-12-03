import Link from "next/link";
import type { Metadata } from "next";
import { VERIFIERS } from "@/lib/core/verifiers";
import { STANDING_DISCLAIMER } from "@/lib/core/types";
import { PROMPT_VERSION } from "@/lib/extract/prompt";
import { getEval, getHealth, getIndex, getRulings, getSeal } from "@/lib/server/data";
import { callStats } from "@/lib/server/stats";
import { Stamp } from "@/components/Stamp";
import { Attribution } from "@/components/Attribution";
import { FoldOnPhone } from "@/components/docs/FoldOnPhone";
import { DocsShell, type DocSection } from "@/components/docs/DocsShell";
import { ApiCall } from "@/components/docs/ApiCall";
import { siteOrigin } from "@/app/_lib/site";
import { ReplyHow } from "@/components/ReplyHow";
import { fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import { VERDICT_LONG, CG_API, GT_SITE } from "@/lib/view/ui";
import type { Ruling, Verdict } from "@/lib/core/types";

export const revalidate = 300;
export const metadata: Metadata = { title: "Docs", description: "The rules of the register, the verifier schedule, data sources, the API and the limits of what Sworn can check." };

const VERDICTS: { v: Verdict; when: string }[] = [
  { v: "holds", when: "The chain or Coingecko shows what the filing says, within the stated tolerance." },
  { v: "differs", when: "The data shows something else. The ruling states both values and the size of the gap, and asks the issuer to explain." },
  { v: "breached", when: "A commitment, such as a lock or a schedule, was broken by a transaction after the filing." },
  { v: "changed", when: "The claim was true when filed, and the chain has moved since. Nothing is asked, unless the move crosses declared roles (Rule 3.6); then the ruling asks, as a question." },
  { v: "doesnt_add_up", when: "The filing's own numbers contradict each other: rows that don't sum, percentages that don't match amounts." },
  { v: "cant_check", when: "No public data can settle the claim. The ruling says what would settle it." },
  { v: "under_review", when: "Not a verdict on the claim: the ruling is held back while its notice is checked by hand. It is published after the hand check and 48 hours' notice to the issuer." },
];

const RPC_USE: Record<string, string> = {
  getAccountInfo: "mint supply and authorities, account owners, Squads multisigs",
  getTokenAccountsByOwner: "what a declared wallet holds",
  getSignaturesForAddress: "when a token account last moved",
  getTransaction: "how much moved, and to whom",
};

export default async function DocsPage() {
  const [index, health, stats, ev, seal, origin] = await Promise.all([getIndex(), getHealth(), callStats(), getEval(), getSeal(), siteOrigin()]);
  const sets = await Promise.all(index.map((m) => getRulings(m.filingId)));
  const byRule: Record<string, (Ruling & { issuer: string })[]> = {};
  sets.forEach((s, i) => s?.rulings.forEach((r) => (byRule[r.rule] ??= []).push({ ...r, issuer: index[i].issuer })));
  const families = Array.from(new Set(VERIFIERS.map((v) => v.family)));
  const cg = stats.rows.filter((r) => r.kind === "coingecko");
  const rpc = stats.rows.filter((r) => r.kind === "solana-rpc");
  const famId = (f: string) => "v-" + f.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, "");

  const API: { id: string; method: "GET" | "POST"; path: string; does: string; curl: string; tryable?: boolean; note?: string }[] = [
    { id: "api-rulings", method: "GET", path: "/api/rulings", does: "Every filing on the register with its verdict counts.", curl: `curl -s ${origin}/api/rulings`, tryable: true },
    { id: "api-ruling", method: "GET", path: "/api/rulings/jito", does: "One filing's rulings, each with its exhibits, its hash and the Merkle proof that puts it in the seal.", curl: `curl -s ${origin}/api/rulings/jito`, tryable: true },
    { id: "api-notices", method: "GET", path: "/api/notices", does: "Every notice, newest first, including withdrawn ones and their reasons. A notice about a real issuer that is still under review lists only its number, filing and status.", curl: `curl -s ${origin}/api/notices`, tryable: true },
    { id: "api-seal", method: "GET", path: "/api/seal", does: "The latest seal: root, leaves, memo text and the devnet transaction.", curl: `curl -s ${origin}/api/seal`, tryable: true },
    { id: "api-wallets", method: "GET", path: "/api/declared-wallets", does: "Every wallet each filing declares, with its role and current balance, in one file a data provider can load.", curl: `curl -s ${origin}/api/declared-wallets`, tryable: true },
    { id: "api-bench", method: "GET", path: "/api/bench/jito", does: "One filing as the bench replays it: rulings in claim order, each call with its recorded time.", curl: `curl -s ${origin}/api/bench/jito`, tryable: true },
    { id: "api-health", method: "GET", path: "/api/health", does: "The worker's heartbeat and the Coingecko credits it has used.", curl: `curl -s ${origin}/api/health`, tryable: true },
    { id: "api-demo", method: "GET", path: "/api/demo/status", does: "The demonstration token: worker status, the next free slot, recent runs and their measured timings.", curl: `curl -s ${origin}/api/demo/status`, tryable: true },
    { id: "api-hero", method: "GET", path: "/api/hero", does: "Server-sent events: six Jito claims ruled live against Coingecko and Solana, one event per ruling.", curl: `curl -N ${origin}/api/hero`, note: "A stream, so it is not run from this page. Capped per day; when the cap is reached it replays the stored rulings and says so." },
    {
      id: "api-rerun",
      method: "POST",
      path: "/api/rerun",
      does: "Re-run one claim now, under the same rule, against Coingecko and Solana mainnet.",
      curl: `curl -s -X POST ${origin}/api/rerun -H 'content-type: application/json' -d '{"slug":"marinade","claimId":"marinade-c01"}'`,
      note: "Capped per address and per day. The button on each exhibit does the same thing.",
    },
  ];

  const sections: DocSection[] = [
    { id: "start", title: "What Sworn does", group: "Start here", subs: [{ id: "start-words", title: "Words used on this site" }, { id: "start-verdicts", title: "The verdicts" }] },
    { id: "rule-1", title: "What a claim is", label: "Rule 1", group: "The rules of the register", subs: [] },
    { id: "rule-2", title: "How a claim is extracted", label: "Rule 2", group: "The rules of the register", subs: [{ id: "rule-2-guard", title: "The guard's seven checks" }] },
    { id: "rule-3", title: "How a verdict is reached", label: "Rule 3", group: "The rules of the register", subs: [] },
    { id: "verifiers", title: "The verifier schedule", label: "Rule 4", group: "The rules of the register", subs: families.map((f) => ({ id: famId(f), title: f })) },
    { id: "rule-5", title: "Exhibits", label: "Rule 5", group: "The rules of the register", subs: [] },
    { id: "rule-6", title: "Seals on Solana devnet", label: "Rule 6", group: "The rules of the register", subs: [{ id: "rule-6-memo", title: "The memo formats" }] },
    { id: "rule-7", title: "Notices", label: "Rule 7", group: "The rules of the register", subs: [] },
    { id: "sources", title: "Data sources", label: "Rule 8", group: "The rules of the register", subs: [{ id: "sources-cg", title: "Coingecko endpoints" }, { id: "sources-rpc", title: "Solana RPC methods" }] },
    { id: "reply", title: "Explanations from issuers", label: "Rule 9", group: "The rules of the register", subs: [] },
    { id: "limits", title: "What Sworn cannot check", label: "Rule 10", group: "The rules of the register", subs: [] },
    { id: "eval", title: "How the reader is evaluated", label: "Rule 11", group: "The rules of the register", subs: [{ id: "eval-rows", title: "Every labelled claim" }] },
    { id: "api", title: "The API", label: "Rule 12", group: "Reference", subs: API.map((a) => ({ id: a.id, title: `${a.method} ${a.path.replace("/jito", "/{slug}")}` })).concat([{ id: "api-planned", title: "Planned, not live" }]) },
  ];

  return (
    <section className="page-top docs-page" id="top">
      <div className="wrap">
        <div className="docs-head">
          <h1>Docs</h1>
          <p className="lede">How Sworn reads a filing, rules each claim, keeps its evidence and seals it, and where it stops. Every ruling names the rule and verifier version that made it, so any verdict can be checked against the text below.</p>
        </div>
        <FoldOnPhone />
        <DocsShell sections={sections}>
          <div className="docs-paper paper">
            <section id="start" data-doc className="doc-s">
              <h2>What Sworn does</h2>
              <p>
                Token issuers publish Token Transparency filings: a standard set of answers about supply, allocations, vesting, declared wallets and market-maker deals. The Blockworks register publishes them and checks that every question has an answer. It does not check that the answers are true. Sworn does that second check, claim by claim, against Coingecko and the Solana chain, and keeps the evidence.
              </p>
              <h3 id="start-words">Words used on this site</h3>
              <dl className="doc-dl">
                <dt>Filing</dt>
                <dd>One issuer&apos;s Token Transparency answers, exactly as published.</dd>
                <dt>Claim</dt>
                <dd>One statement in a filing that public data could prove or disprove, kept with its exact words.</dd>
                <dt>Ruling</dt>
                <dd>The verdict on one claim, with what the filing says, what the data shows and the calls behind it.</dd>
                <dt>Exhibit</dt>
                <dd>The record of one call: what was asked, when, the slot, the time it took and a hash of the reply.</dd>
                <dt>Notice</dt>
                <dd>A public request for an explanation, filed when a ruling asks the issuer for one. Replies are free and are published next to the notice.</dd>
                <dt>Seal</dt>
                <dd>One Merkle root over every ruling&apos;s hash, written to a memo on Solana devnet, so a changed ruling can be detected against an earlier seal.</dd>
              </dl>
              <h3 id="start-verdicts">The verdicts</h3>
              <div className="doc-verdicts">
                {VERDICTS.map((x) => (
                  <div key={x.v}>
                    <Stamp verdict={x.v} id={"doc-" + x.v} small />
                    <p className="small">{x.when}</p>
                  </div>
                ))}
              </div>
            </section>

            <section id="rule-1" data-doc className="doc-s">
              <h2>
                <span>Rule 1.</span> What a claim is
              </h2>
              <p>A claim is one statement in a filing that the chain or a market data source could prove or disprove: a mint address, a supply figure, a declared wallet and what it holds, an allocation table, a lock, a market-maker loan, a buyback, a multisig threshold.</p>
              <p>1.1 A claim keeps the exact words it came from. The quote, not a paraphrase, is what gets ruled.</p>
              <p>1.2 Template text written by the filing standard (instructions and definitions) is never a claim. It is detected by appearing word for word in two or more filings.</p>
              <p>1.3 A statement about the future (&ldquo;will vest monthly&rdquo;) is a commitment. It is ruled when the date it names has passed, or when a transaction breaks it.</p>
            </section>

            <section id="rule-2" data-doc className="doc-s">
              <h2>
                <span>Rule 2.</span> How a claim is extracted
              </h2>
              <p>2.1 The reader is Gemini 3.5 Flash on Google Cloud Vertex AI, temperature 0, with a fixed prompt (version {PROMPT_VERSION}) and a JSON schema. It lists claims; it never rules them.</p>
              <h3 id="rule-2-guard">2.2 The guard&apos;s seven checks</h3>
              <p>The guard is code. It strikes a claim when any check fails:</p>
              <ul className="doc-ul">
                <li>G1: the quote is in the filing, word for word (spacing and case aside), in the section cited.</li>
                <li>G2: every number and date the reader extracted is written in the quote.</li>
                <li>G3: every address is a valid 32-byte Solana address written in the quote.</li>
                <li>G4: an omission sweep finds addresses the reader skipped and adds them as rules-only claims.</li>
                <li>G5: the claim type fits its words: a dollar figure is never a token amount, and a share of supply is never a total.</li>
                <li>G6: a percent carries its base in the quote (&ldquo;of total supply&rdquo;, &ldquo;of fees&rdquo;): a buyback percent must be a share of revenue or fees, a supply figure can&apos;t be a share of revenue, and the token&apos;s own mint can&apos;t be named as a wallet, lock or program.</li>
                <li>G7: the claim has something to check (a holding with an amount or percent, an allocation with numbers), and it is not a duplicate of a claim already kept. One-row allocation claims from the same table are merged into one table first.</li>
              </ul>
              <p>2.3 A reviewer can add a claim by hand (for example two passages that state the same date differently). Hand claims pass the same guard, and both passages must be verbatim.</p>
              <p>2.4 Struck claims are listed on each ruling page with the check that failed. They are never ruled.</p>
            </section>

            <section id="rule-3" data-doc className="doc-s">
              <h2>
                <span>Rule 3.</span> How a verdict is reached
              </h2>
              <p>3.1 Each claim type is routed to one verifier in the schedule (Rule 4). The verifier is a fixed function with a version number and a stated tolerance. It reads only through recorded calls.</p>
              <p>3.2 There are six verdicts, listed under <a href="#start-verdicts">the verdicts</a> above. Under review is not a seventh: it marks a ruling held back while its notice is checked by hand, and is counted on its own.</p>
              <p>3.3 A source that fails during a run never turns a ruling into a blank. The last good ruling stays, marked &ldquo;not checked now&rdquo; with its age.</p>
              <p>3.4 Every ruling names the slot or the time of the data it read. Rulings never say &ldquo;today&rdquo;.</p>
              <p>3.5 Each verdict is one count, the same on every page and in the API. A mint identity check (the mint address is the token) is a Holds and is counted with the other Holds; its ruling says it is an identity check. An address whose stated role nothing on chain records (&ldquo;Address exists, role not checked&rdquo;) is a Can&apos;t check, never a Holds.</p>
              <p>3.6 Declared wallets and their roles:</p>
              <ul className="doc-ul">
                <li>3.6.1 A balance under 0.01% of supply and under $1,000 is dust: it does not count as holding a role.</li>
                <li>3.6.2 A move between two declared wallets with the same role is internal: the role still holds, and the ruling notes the move.</li>
                <li>3.6.3 A move that crosses roles (say from a treasury to a team wallet) is ruled Changed since filing, and the ruling asks the issuer to explain it, as a question.</li>
                <li>3.6.4 W-201 compares a wallet with its balance on the filing date and with the filing&apos;s own dated statements, not with today&apos;s balance alone.</li>
                <li>3.6.5 An account owned by a program is named by that program (a vesting lock, a multisig), not called a wallet.</li>
                <li>3.6.6 A stream to the sender&apos;s own wallet, or a lock the sender can cancel, is ruled &ldquo;revocable by the issuer&rdquo;, not locked.</li>
              </ul>
              <p>3.7 An &ldquo;as of&rdquo; figure that can&apos;t be re-read at its date is never ruled Changed or Differs: the ruling says what moved since, and why it can&apos;t say more.</p>
            </section>

            <section id="verifiers" data-doc className="doc-s">
              <h2>
                <span>Rule 4.</span> The verifier schedule
              </h2>
              <p>
                {VERIFIERS.length} verifiers, each as a form: its code, what it checks, the exact calls, its tolerance, and where it was applied in the current register.
              </p>
              {families.map((fam) => (
                <div key={fam} className="vf-fam">
                  <h3 id={famId(fam)}>{fam}</h3>
                  {VERIFIERS.filter((v) => v.family === fam).map((v) => {
                    const applied = byRule[v.code] ?? [];
                    const counts: Partial<Record<Verdict, number>> = {};
                    for (const r of applied) counts[r.verdict] = (counts[r.verdict] ?? 0) + 1;
                    return (
                      <details key={v.code} id={v.code} className="vf fold-phone" open>
                        <summary className="vf-cap">
                          <span className="vf-form">Form {v.code}</span>
                          <span className="vf-t">{v.title}</span>
                          <span className="vf-v">Version {v.version}</span>
                        </summary>
                        <p className="vf-rule">{v.rule}</p>
                        <dl className="vf-dl">
                          <div>
                            <dt>Tolerance</dt>
                            <dd>{v.tolerance}</dd>
                          </div>
                          <div>
                            <dt>Calls</dt>
                            <dd>
                              <ul className="vf-srcs wide">
                                {v.sources.map((s) => (
                                  <li key={s}>
                                    <code className="code vf-src">{s}</code>
                                  </li>
                                ))}
                              </ul>
                              <details className="vf-calls narrow">
                                <summary>
                                  {v.sources.length} call{v.sources.length === 1 ? "" : "s"}
                                </summary>
                                <ul className="vf-srcs">
                                  {v.sources.map((s) => (
                                    <li key={s}>
                                      <code className="code vf-src">{s}</code>
                                    </li>
                                  ))}
                                </ul>
                              </details>
                            </dd>
                          </div>
                          <div>
                            <dt>Applied</dt>
                            <dd>
                              {applied.length ? (
                                <>
                                  {applied.length} live ruling{applied.length === 1 ? "" : "s"}: {(Object.entries(counts) as [Verdict, number][]).map(([k, n]) => `${n} ${VERDICT_LONG[k].toLowerCase()}`).join(", ")}.{" "}
                                  {applied.slice(0, 8).map((r, i) => (
                                    <span key={r.claimId}>
                                      {i ? ", " : ""}
                                      <a href={`/filings/${r.slug}#${r.claimId}`}>
                                        {r.issuer} claim {Number(r.claimId.replace(/^.*-c/, "")) || r.claimId}
                                      </a>
                                    </span>
                                  ))}
                                  {applied.length > 8 ? `, and ${applied.length - 8} more` : ""}.
                                </>
                              ) : (
                                "Not applied in the current register: no filing makes this kind of claim yet."
                              )}
                            </dd>
                          </div>
                        </dl>
                      </details>
                    );
                  })}
                </div>
              ))}
            </section>

            <section id="rule-5" data-doc className="doc-s">
              <h2>
                <span>Rule 5.</span> Exhibits
              </h2>
              <p>5.1 Every call a verifier makes becomes an exhibit: the key-free URL or the RPC method and parameters, HTTP status, time in milliseconds, slot, a short excerpt of the response and the sha256 of the full response body.</p>
              <p>5.2 Exhibits are lettered in one sequence per ruling page, in document order (Exhibit A, B, C). The calls inside an exhibit are numbered A.1, A.2.</p>
              <p>5.3 Any reader can repeat a call. Coingecko calls need your own API key; Sworn never shows its own.</p>
            </section>

            <section id="rule-6" data-doc className="doc-s">
              <h2>
                <span>Rule 6.</span> Seals on Solana devnet
              </h2>
              <p>6.1 A ruling&apos;s hash is the sha256 of the canonical JSON (keys sorted, no whitespace) of its content: the verdict, the wording, the evidence and the transactions it cites. The time it was checked, the slot and the dollar prices are left out, so re-checking an unchanged ruling gives the same hash.</p>
              <p>6.2 When rulings change, the hourly run builds a Merkle tree over all ruling hashes (leaf = sha256(&ldquo;leaf:&rdquo; + hash), node = sha256(&ldquo;node:&rdquo; + left + right), an odd node carried up) and the notary writes one memo with the Solana Memo program.</p>
              <h3 id="rule-6-memo">The memo formats</h3>
              <pre className="code">sworn:v1:root:&lt;merkle root&gt;:&lt;count&gt;:&lt;epoch hour&gt;{"\n"}sworn:v1:notice:&lt;notice id&gt;:&lt;ruling hash&gt;{"\n"}sworn:v1:withdraw:&lt;notice id&gt;:&lt;sha256 of the reason&gt;</pre>
              <p>6.3 Every notice is sealed when it is filed, not at the next hour, and so is every withdrawal and cure. When the ruling under an open notice changes, the notice is sealed again with the new hash and the earlier seals stay listed. Seals are on Solana devnet; nothing is written to mainnet.</p>
              <p>6.4 All seals are written to Solana devnet. Mainnet seals need the operator&apos;s approval and a funded notary.</p>
              <p>
                6.5 &ldquo;Verify in your browser&rdquo;, on every filing page, recomputes the hashes and the root with your browser&apos;s own crypto and reads the memo from devnet RPC directly.
                {seal ? ` The latest seal is ${seal.id}: ${fmtInt(seal.count)} rulings, written ${fmtDateTimeUtc(seal.at)}.` : ""}
              </p>
            </section>

            <section id="rule-7" data-doc className="doc-s">
              <h2>
                <span>Rule 7.</span> Notices
              </h2>
              <p>7.1 A notice is filed when a ruling asks the issuer for an explanation. Differs, Breached and Doesn&apos;t add up ask; Changed since filing asks only when a move crosses declared roles (Rule 3.6). Holds and Can&apos;t check never ask. Replies are free (Rule 9).</p>
              <p>7.2 Notice text is built from the notice&apos;s fields, in plain ASCII, at most 270 characters: the issuer and who wrote the filing (the issuer, or Blockworks from public sources), the section, the finding, what is asked, and the link. It carries no tags.</p>
              <p>7.3 A notice about a real issuer is checked by hand and sent to the issuer. Its post text is shown only 48 hours after that.</p>
              <p>7.4 A notice is never deleted. When its ruling no longer stands, or a reviewer finds it wrong, it is withdrawn with the reason, and the withdrawal is sealed.</p>
              <p>7.5 Every ruling and notice carries this line: &ldquo;{STANDING_DISCLAIMER}&rdquo;</p>
            </section>

            <section id="sources" data-doc className="doc-s">
              <h2>
                <span>Rule 8.</span> Data sources
              </h2>
              <p>
                <a href={CG_API}>Coingecko&apos;s API</a> (market endpoints, and on-chain endpoints powered by <a href={GT_SITE}>GeckoTerminal</a>) and Solana mainnet RPC. Calls go through a gate (at most 4 Coingecko calls in flight, 150 ms apart), back off on 429 and 5xx, time out at 8 s, and are cached per endpoint. Counts below are read from the agent&apos;s own log. Worker heartbeat: {health.at ? fmtDateTimeUtc(health.at) : "none yet"}.
              </p>
              <h3 id="sources-cg">Coingecko endpoints</h3>
              <div className="table-scroll">
                <table className="table doc-table">
                  <thead>
                    <tr>
                      <th>Endpoint</th>
                      <th className="r">Calls</th>
                      <th className="r">Credits</th>
                      <th>Last call</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cg.map((r) => (
                      <tr key={r.endpoint}>
                        <td className="code">{r.endpoint}</td>
                        <td className="r num">{fmtInt(r.calls)}</td>
                        <td className="r num">{fmtInt(r.credits)}</td>
                        <td className="tiny">
                          {r.last ? fmtDateTimeUtc(r.last) : ""} {r.lastStatus ? `(HTTP ${r.lastStatus})` : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h3 id="sources-rpc">Solana RPC methods</h3>
              <div className="table-scroll">
                <table className="table doc-table">
                  <thead>
                    <tr>
                      <th>Method</th>
                      <th className="r">Calls</th>
                      <th>Used for</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rpc.map((r) => (
                      <tr key={r.endpoint}>
                        <td className="code">{r.endpoint}</td>
                        <td className="r num">{fmtInt(r.calls)}</td>
                        <td className="small">{RPC_USE[r.endpoint] ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ marginTop: 12 }}>
                <Attribution />
              </div>
            </section>

            <section id="reply" data-doc className="doc-s">
              <h2>
                <span>Rule 9.</span> Explanations from issuers
              </h2>
              <p>9.1 A notice asks the issuer to explain. It states what the filing says and what the data shows, and never alleges intent.</p>
              <p>9.2 A notice about a real issuer is checked by hand and sent to the issuer before its post text is shown, and the post text stays hidden for 48 hours after that.</p>
              <p>9.3 A reply is free. <ReplyHow lead="" /></p>
              <p>9.4 A reply never changes a ruling; only the chain can.</p>
              <p className="small">
                <Link href="/about#reply">How Sworn asks issuers to explain</Link>
              </p>
            </section>

            <section id="limits" data-doc className="doc-s">
              <h2>
                <span>Rule 10.</span> What Sworn cannot check
              </h2>
              <ul className="doc-ul">
                <li>10.1 Movements, not reasons. An empty wallet may have a good explanation; a ruling asks, it does not accuse.</li>
                <li>10.2 Off-chain facts: contracts, legal entities, market-maker terms without a declared wallet.</li>
                <li>10.3 Who holds the keys of a multisig. Sworn reads the threshold and the voters only.</li>
                <li>10.4 Indexing lag. Coingecko&apos;s on-chain data can trail the chain; RPC is the reference when they disagree, and both are shown.</li>
                <li>10.5 Tolerance choices. Each verifier publishes its tolerance; a different one could change a ruling.</li>
                <li>10.6 Claims the reader missed. They are not ruled at all. Rule 11 says how many.</li>
                <li>10.7 Coingecko&apos;s total supply can lag burns. When it disagrees with the chain, the ruling says so and uses the chain.</li>
              </ul>
            </section>

            <section id="eval" data-doc className="doc-s">
              <h2>
                <span>Rule 11.</span> How the reader is evaluated
              </h2>
              <p>{ev?.note}</p>
              <p>
                First run, unedited: <b>{ev?.totals?.found ?? 0}</b> of <b>{ev?.totals?.labelled ?? 0}</b> labelled claims found ({Math.round((ev?.totals?.recall ?? 0) * 100)}%).
              </p>
              <div className="eval-bars">
                {(ev?.filings ?? []).map((f: any) => (
                  <div key={f.slug} className="eb">
                    <span className="eb-n">{f.slug[0].toUpperCase() + f.slug.slice(1)}</span>
                    <span className="eb-bar" aria-hidden="true">
                      <i style={{ width: `${Math.round(f.recall * 100)}%` }} />
                    </span>
                    <span className="eb-v small">
                      {f.found} of {f.labelled}
                    </span>
                  </div>
                ))}
              </div>
              <h3 id="eval-rows">Every labelled claim</h3>
              <details className="fold-phone ev-fold" open>
                <summary>
                  All {(ev?.filings ?? []).reduce((n: number, f: any) => n + f.rows.length, 0)} labelled claims
                </summary>
              <div className="table-scroll">
                <table className="table stack doc-table">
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
                          <td className="num" data-k="Label">
                            {r.id}
                          </td>
                          <td data-k="Filing">{index.find((m) => m.slug === f.slug)?.issuer ?? f.slug}</td>
                          <td className="small" data-k="What">
                            {r.what}
                          </td>
                          <td className={`small${r.result === "missed" ? " ev-miss" : ""}`} data-k="Result">
                            {r.result}
                          </td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
              </details>
            </section>

            <section id="api" data-doc className="doc-s">
              <h2>
                <span>Rule 12.</span> The API
              </h2>
              <p>Plain JSON over HTTPS, no key and no account. Every ruling carries its hash, so another agent can check a token&apos;s filing without taking Sworn&apos;s word for it: recompute the hash, find it in the seal&apos;s leaves, and read the root from the devnet memo.</p>
              {API.map((a) => (
                <div key={a.id} className="api">
                  <h3 id={a.id}>
                    <span className={`api-m m-${a.method.toLowerCase()}`}>{a.method}</span> <code className="code">{a.path.replace("/jito", "/{slug}")}</code>
                  </h3>
                  <p className="small">{a.does}</p>
                  {a.note && <p className="tiny soft">{a.note}</p>}
                  <ApiCall curl={a.curl} path={a.path} tryable={a.tryable} />
                </div>
              ))}
              <h3 id="api-planned">Planned, not live</h3>
              <p className="small">An MCP server at /api/mcp with the tools list_filings, get_ruling, get_claim, get_notices, check_wallet and explain_verdict, and a paid ruling bundle over x402 at $0.01 in USDC on Solana. Neither is built yet.</p>
            </section>
          </div>
        </DocsShell>
      </div>
    </section>
  );
}
