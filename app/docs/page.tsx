import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { VERIFIERS } from "@/lib/core/verifiers";
import { STANDING_DISCLAIMER } from "@/lib/core/types";
import { PROMPT_VERSION } from "@/lib/extract/prompt";
import { getEval, getHealth, getIndex, getRulings, getSeal } from "@/lib/server/data";
import { callStats } from "@/lib/server/stats";
import { Attribution } from "@/components/ui/Attribution";
import { I, type IconName } from "@/components/ui/Icons";
import { Dot, Pill, V, ORDER } from "@/components/ui/verdict";
import { FoldOnPhone } from "@/components/docs/FoldOnPhone";
import { DocsShell, type DocSection } from "@/components/docs/DocsShell";
import { ApiCall } from "@/components/docs/ApiCall";
import { siteOrigin } from "@/app/_lib/site";
import { ReplyHow } from "@/components/ReplyHow";
import { fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import { CG_API, GT_SITE } from "@/lib/view/ui";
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

/** One numbered clause of a rule: the number sits in its own column so the text lines up. */
function Cl({ n, children }: { n: string; children: ReactNode }) {
  return (
    <p className="dx-cl">
      <span className="dx-cn">{n}</span>{" "}
      <span>{children}</span>
    </p>
  );
}
function Li({ n, children }: { n: string; children: ReactNode }) {
  return (
    <li className="dx-cl">
      <span className="dx-cn">{n}</span>{" "}
      <span>{children}</span>
    </li>
  );
}
function H2({ rule, children }: { rule?: string; children: ReactNode }) {
  return (
    <header className="dx-sh">
      {rule ? <span className="dx-rule">{rule}</span> : null}
      <h2>{children}</h2>
    </header>
  );
}

export default async function DocsPage() {
  const [index, health, stats, ev, seal, origin] = await Promise.all([getIndex(), getHealth(), callStats(), getEval(), getSeal(), siteOrigin()]);
  const sets = await Promise.all(index.map((m) => getRulings(m.filingId)));
  const byRule: Record<string, (Ruling & { issuer: string })[]> = {};
  sets.forEach((s, i) => s?.rulings.forEach((r) => (byRule[r.rule] ??= []).push({ ...r, issuer: index[i].issuer })));
  const liveRulings = sets.reduce((n, s) => n + (s?.rulings.length ?? 0), 0);
  const families = Array.from(new Set(VERIFIERS.map((v) => v.family)));
  const cg = stats.rows.filter((r) => r.kind === "coingecko");
  const rpc = stats.rows.filter((r) => r.kind === "solana-rpc");
  const cgCalls = cg.reduce((n, r) => n + r.calls, 0);
  const cgCached = cg.reduce((n, r) => n + r.cached, 0);
  const rpcCalls = rpc.reduce((n, r) => n + r.calls, 0);
  const famId = (f: string) => "v-" + f.toLowerCase().replace(/[^a-z]+/g, "-").replace(/-$/, "");
  const recall = Math.round((ev?.totals?.recall ?? 0) * 100);
  const evRows: number = (ev?.filings ?? []).reduce((n: number, f: any) => n + f.rows.length, 0);

  const API: { id: string; method: "GET" | "POST"; path: string; shown: string; does: string; curl: string; tryable?: boolean; note?: string; cache?: string }[] = [
    { id: "api-rulings", method: "GET", path: "/api/rulings", shown: "/api/rulings", does: "Every filing on the register with its verdict counts.", curl: `curl -s ${origin}/api/rulings`, tryable: true, cache: "60 s" },
    { id: "api-ruling", method: "GET", path: "/api/rulings/streamflow", shown: "/api/rulings/{slug}", does: "One filing's rulings, each with its exhibits, its hash and the Merkle proof that puts it in the seal.", curl: `curl -s ${origin}/api/rulings/streamflow`, tryable: true, cache: "60 s" },
    { id: "api-notices", method: "GET", path: "/api/notices", shown: "/api/notices", does: "Every notice, newest first, including withdrawn ones and their reasons. A notice about a real issuer that is still under review lists only its number, filing and status.", curl: `curl -s ${origin}/api/notices`, tryable: true, cache: "60 s" },
    { id: "api-seal", method: "GET", path: "/api/seal", shown: "/api/seal", does: "The latest seal: root, leaves, memo text and the devnet transaction.", curl: `curl -s ${origin}/api/seal`, tryable: true, cache: "60 s" },
    { id: "api-declared-wallets", method: "GET", path: "/api/declared-wallets", shown: "/api/declared-wallets", does: "Every wallet each filing declares, with its role and current balance, in one file a data provider can load.", curl: `curl -s ${origin}/api/declared-wallets`, tryable: true, cache: "300 s" },
    { id: "api-coingecko-discrepancies", method: "GET", path: "/api/coingecko-discrepancies", shown: "/api/coingecko-discrepancies", does: "Where Coingecko's figures and the chain disagree: non-circulating supply against the declared wallets, total supply against the mint, and circulating supply implied on a past date. Rulings under review are never listed.", curl: `curl -s ${origin}/api/coingecko-discrepancies`, tryable: true, cache: "300 s" },
    { id: "api-bench", method: "GET", path: "/api/bench/streamflow", shown: "/api/bench/{slug}", does: "One filing as the bench replays it: rulings in claim order, each call with its recorded time.", curl: `curl -s ${origin}/api/bench/streamflow`, tryable: true, cache: "300 s" },
    { id: "api-health", method: "GET", path: "/api/health", shown: "/api/health", does: "The worker's heartbeat and the Coingecko credits it has used.", curl: `curl -s ${origin}/api/health`, tryable: true, cache: "30 s" },
    { id: "api-demo", method: "GET", path: "/api/demo/status", shown: "/api/demo/status", does: "The demonstration token: worker status, the next free slot, recent runs and their measured timings.", curl: `curl -s ${origin}/api/demo/status`, tryable: true, cache: "none while a run is pending" },
    { id: "api-check", method: "GET", path: `/api/check/${index.find((m) => m.slug === "streamflow")?.mint ?? "{mint}"}`, shown: "/api/check/{mint}", does: "For an agent about to swap a token: does this Solana mint have a filing, how its rulings split, any published notices and the latest sealed root. Held claims are counted, never described. Not investment advice.", curl: `curl -s ${origin}/api/check/{mint}`, tryable: true, cache: "60 s", note: "Open to any origin (CORS), read-only." },
    { id: "api-mcp", method: "POST", path: "/api/mcp", shown: "/api/mcp", does: "Sworn as an MCP server (Streamable HTTP, stateless, read-only). Tools: check_token, get_ruling, list_notices, get_seal. It never writes, signs or calls Coingecko; it reads the same published files as this site.", curl: `curl -s -X POST ${origin}/api/mcp -H 'content-type: application/json' -H 'accept: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`, note: "Add it to an MCP client as a remote server at this URL. A JSON-RPC endpoint, so it is not run from this page." },
    { id: "api-reply-blink", method: "GET", path: "/api/actions/reply/{notice}", shown: "/api/actions/reply/{notice}", does: "The issuer reply as a Solana Action (Blink). GET returns the card for a published notice; POST with the issuer's account returns an unsigned devnet Memo transaction that the issuer's wallet signs. The reply is public, signed by the issuer and attached to the notice. Sworn never contacts issuers and never signs for them.", curl: `curl -s ${origin}/api/actions/reply/{notice}`, note: "Only published notices have a card; one under review returns 404. Devnet only, so a reply costs a fraction of a cent of devnet SOL." },
    { id: "api-hero", method: "GET", path: "/api/hero", shown: "/api/hero", does: "Server-sent events: four Jito claims ruled live against Coingecko and Solana, one event per ruling.", curl: `curl -N ${origin}/api/hero`, note: "A stream, so it is not run from this page. Capped per day; when the cap is reached it replays the stored rulings and says so." },
    {
      id: "api-rerun",
      method: "POST",
      path: "/api/rerun",
      shown: "/api/rerun",
      does: "Re-run one claim now, under the same rule, against Coingecko and Solana mainnet.",
      curl: `curl -s -X POST ${origin}/api/rerun -H 'content-type: application/json' -d '{"slug":"marinade","claimId":"marinade-0f8197"}'`,
      note: "Capped per address and per day. The button on each exhibit does the same thing.",
    },
  ];

  const R = "The rules of the register";
  const sections: DocSection[] = [
    { id: "start", title: "What Sworn does", group: "Start here", icon: "book", subs: [{ id: "start-words", title: "Words used on this site" }, { id: "verdicts", title: "The verdicts" }] },
    { id: "rule-1", title: "What a claim is", label: "Rule 1", group: R, subs: [] },
    { id: "rule-2", title: "How a claim is extracted", label: "Rule 2", group: R, subs: [{ id: "rule-2-guard", title: "The guard's seven checks" }] },
    { id: "rule-3", title: "How a verdict is reached", label: "Rule 3", group: R, subs: [{ id: "rule-3-roles", title: "Declared wallets and their roles" }] },
    { id: "verifiers", title: "The verifier schedule", label: "Rule 4", group: R, subs: [{ id: "verifiers-index", title: "All verifiers" }, ...families.map((f) => ({ id: famId(f), title: f }))] },
    { id: "rule-5", title: "Exhibits", label: "Rule 5", group: R, subs: [] },
    { id: "rule-6", title: "Seals on Solana devnet", label: "Rule 6", group: R, subs: [{ id: "rule-6-memo", title: "The memo formats" }, { id: "verify", title: "Verify a seal yourself" }] },
    { id: "rule-7", title: "Notices", label: "Rule 7", group: R, subs: [] },
    { id: "sources", title: "Data sources", label: "Rule 8", group: R, subs: [{ id: "sources-cg", title: "Coingecko endpoints" }, { id: "sources-rpc", title: "Solana RPC methods" }] },
    { id: "reply", title: "Explanations from issuers", label: "Rule 9", group: R, subs: [] },
    { id: "limits", title: "What Sworn cannot check", label: "Rule 10", group: R, subs: [] },
    { id: "eval", title: "How the reader is evaluated", label: "Rule 11", group: R, subs: [{ id: "eval-rows", title: "Every labelled claim" }] },
    { id: "api", title: "The API", label: "Rule 12", group: "Reference", icon: "code", subs: [...API.map((a) => ({ id: a.id, title: `${a.method} ${a.shown}` })), { id: "api-planned", title: "Planned, not live" }] },
  ];

  const quick: { href: string; icon: IconName; t: string; d: string }[] = [
    { href: "#rules", icon: "book", t: "The rules", d: "How a claim becomes a ruling, a notice and a seal" },
    { href: "#verifiers", icon: "gavel", t: "Verifiers", d: `${VERIFIERS.length} checks, each with its calls and tolerance` },
    { href: "#sources", icon: "gecko", t: "Data sources", d: `${fmtInt(cgCalls)} Coingecko and ${fmtInt(rpcCalls)} Solana RPC calls logged` },
    { href: "#api", icon: "code", t: "API reference", d: "Plain JSON, no key, with hashes you can check" },
  ];

  return (
    <div className="dx-page" id="top">
      <FoldOnPhone />
      <DocsShell sections={sections}>
        <header className="dx-hero">
          <nav className="dx-crumb" aria-label="Breadcrumb">
            <Link href="/">Sworn</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">Docs</span>
          </nav>
          <h1>Docs</h1>
          <p className="dx-lede">How Sworn reads a filing, rules each claim, keeps its evidence and seals it, and where it stops. Every ruling names the rule and verifier version that made it, so any verdict can be checked against the text below.</p>
          <ul className="dx-quick">
            {quick.map((q) => (
              <li key={q.href}>
                <a href={q.href}>
                  <span className="ic" aria-hidden="true">
                    <I name={q.icon} />
                  </span>
                  <b>{q.t}</b>
                  <span>{q.d}</span>
                </a>
              </li>
            ))}
          </ul>
          <dl className="dx-facts">
            <div>
              <dt>Live rulings</dt>
              <dd>{fmtInt(liveRulings)}</dd>
            </div>
            <div>
              <dt>Verifiers</dt>
              <dd>{VERIFIERS.length}</dd>
            </div>
            <div>
              <dt>Coingecko endpoints used</dt>
              <dd>{cg.length}</dd>
            </div>
            <div>
              <dt>Reader recall, labelled set</dt>
              <dd>{recall}%</dd>
            </div>
          </dl>
        </header>

        <section id="start" data-doc className="dx-s">
          <H2>What Sworn does</H2>
          <p>
            Token issuers publish Token Transparency filings: a standard set of answers about supply, allocations, vesting, declared wallets and market-maker deals. The Blockworks register publishes them and checks that every question has an answer. It does not check that the answers are true. Sworn does that second check, claim by claim, against Coingecko and the Solana chain, and keeps the evidence.
          </p>
          <h3 id="start-words">Words used on this site</h3>
          <dl className="dx-terms">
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
          <span id="start-verdicts" className="dx-alias" aria-hidden="true" />
          <h3 id="verdicts">The verdicts</h3>
          <ul className="dx-verdicts">
            {VERDICTS.map((x) => (
              <li key={x.v}>
                <Pill v={x.v} />
                <p>{x.when}</p>
              </li>
            ))}
          </ul>
        </section>

        <div id="rules" className="dx-group-h">
          <p className="dx-gk">The rules of the register</p>
          <p>Eleven rules decide how a filing becomes rulings, exhibits, notices and seals. Rule 12 is the API that publishes them.</p>
        </div>

        <section id="rule-1" data-doc className="dx-s">
          <H2 rule="Rule 1">What a claim is</H2>
          <p>A claim is one statement in a filing that the chain or a market data source could prove or disprove: a mint address, a supply figure, a declared wallet and what it holds, an allocation table, a lock, a market-maker loan, a buyback, a multisig threshold.</p>
          <Cl n="1.1">A claim keeps the exact words it came from. The quote, not a paraphrase, is what gets ruled.</Cl>
          <Cl n="1.2">Template text written by the filing standard (instructions and definitions) is never a claim. It is detected by appearing word for word in two or more filings.</Cl>
          <Cl n="1.3">A statement about the future (&ldquo;will vest monthly&rdquo;) is a commitment. It is ruled when the date it names has passed, or when a transaction breaks it.</Cl>
        </section>

        <section id="rule-2" data-doc className="dx-s">
          <H2 rule="Rule 2">How a claim is extracted</H2>
          <Cl n="2.1">
            The reader is Gemini 3.5 Flash on Google Cloud Vertex AI, temperature 0, with a fixed prompt (version {PROMPT_VERSION}) and a JSON schema. It lists claims; it never rules them.
          </Cl>
          <h3 id="rule-2-guard">2.2 The guard&apos;s seven checks</h3>
          <p>The guard is code. It strikes a claim when any check fails:</p>
          <div className="tbl-wrap dx-tbl">
            <table className="tbl">
              <caption className="dx-sr">The guard&apos;s seven checks</caption>
              <thead>
                <tr>
                  <th scope="col">Check</th>
                  <th scope="col">What it checks</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["G1", "the quote is in the filing, word for word (spacing and case aside), in the section cited."],
                  ["G2", "every number and date the reader extracted is written in the quote."],
                  ["G3", "every address is a valid 32-byte Solana address written in the quote."],
                  ["G4", "an omission sweep finds addresses the reader skipped and adds them as rules-only claims."],
                  ["G5", "the claim type fits its words: a dollar figure is never a token amount, and a share of supply is never a total."],
                  ["G6", "a percent carries its base in the quote (“of total supply”, “of fees”): a buyback percent must be a share of revenue or fees, a supply figure can't be a share of revenue, and the token's own mint can't be named as a wallet, lock or program."],
                  ["G7", "the claim has something to check (a holding with an amount or percent, an allocation with numbers), and it is not a duplicate of a claim already kept. One-row allocation claims from the same table are merged into one table first."],
                ].map(([k, t]) => (
                  <tr key={k}>
                    <td className="dx-code-cell">
                      <code>{k}</code>
                    </td>
                    <td>{t}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Cl n="2.3">A reviewer can add a claim by hand (for example two passages that state the same date differently). Hand claims pass the same guard, and both passages must be verbatim.</Cl>
          <Cl n="2.4">Struck claims are listed on each ruling page with the check that failed. They are never ruled.</Cl>
        </section>

        <section id="rule-3" data-doc className="dx-s">
          <H2 rule="Rule 3">How a verdict is reached</H2>
          <Cl n="3.1">Each claim type is routed to one verifier in the schedule (Rule 4). The verifier is a fixed function with a version number and a stated tolerance. It reads only through recorded calls.</Cl>
          <Cl n="3.2">
            There are six verdicts, listed under <a href="#verdicts">the verdicts</a> above. Under review is not a seventh: it marks a ruling held back while its notice is checked by hand, and is counted on its own.
          </Cl>
          <Cl n="3.3">A source that fails during a run never turns a ruling into a blank. The last good ruling stays, marked &ldquo;not checked now&rdquo; with its age.</Cl>
          <Cl n="3.4">Every ruling names the slot or the time of the data it read. Rulings never say &ldquo;today&rdquo;.</Cl>
          <Cl n="3.5">
            Each verdict is one count, the same on every page and in the API. A mint identity check (the mint address is the token) is a Holds and is counted with the other Holds; its ruling says it is an identity check. An address whose stated role nothing on chain records (&ldquo;Address exists, role not checked&rdquo;) is a Can&apos;t check, never a Holds.
          </Cl>
          <h3 id="rule-3-roles">3.6 Declared wallets and their roles</h3>
          <ul className="dx-clauses">
            <Li n="3.6.1">A balance under 0.01% of supply and under $1,000 is dust: it does not count as holding a role.</Li>
            <Li n="3.6.2">A move between two declared wallets with the same role is internal: the role still holds, and the ruling notes the move.</Li>
            <Li n="3.6.3">A move that crosses roles (say from a treasury to a team wallet) is ruled Changed since filing, and the ruling asks the issuer to explain it, as a question.</Li>
            <Li n="3.6.4">W-201 compares a wallet with its balance on the filing date and with the filing&apos;s own dated statements, not with today&apos;s balance alone.</Li>
            <Li n="3.6.5">An account owned by a program is named by that program (a vesting lock, a multisig), not called a wallet.</Li>
            <Li n="3.6.6">A stream to the sender&apos;s own wallet, or a lock the sender can cancel, is ruled &ldquo;revocable by the issuer&rdquo;, not locked.</Li>
          </ul>
          <Cl n="3.7">An &ldquo;as of&rdquo; figure that can&apos;t be re-read at its date is never ruled Changed or Differs: the ruling says what moved since, and why it can&apos;t say more.</Cl>
        </section>

        <section id="verifiers" data-doc className="dx-s">
          <H2 rule="Rule 4">The verifier schedule</H2>
          <p>
            {VERIFIERS.length} verifiers, each with its code, what it checks, the exact calls, its tolerance, and where it was applied in the current register.
          </p>
          <h3 id="verifiers-index">All verifiers</h3>
          <div className="tbl-wrap dx-tbl dx-vidx">
            <table className="tbl">
              <caption className="dx-sr">All verifiers</caption>
              <thead>
                <tr>
                  <th scope="col">Code</th>
                  <th scope="col">Checks</th>
                  <th scope="col">Tolerance</th>
                  <th scope="col" className="n">
                    Live rulings
                  </th>
                </tr>
              </thead>
              <tbody>
                {VERIFIERS.map((v) => (
                  <tr key={v.code}>
                    <td className="dx-code-cell">
                      <a href={`#${v.code}`}>
                        <code>{v.code}</code>
                      </a>
                    </td>
                    <td>
                      <b>{v.title}</b>
                      <span className="dx-fam">{v.family}</span>
                    </td>
                    <td className="dx-tol">{v.tolerance}</td>
                    <td className="n">{fmtInt((byRule[v.code] ?? []).length)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {families.map((fam) => (
            <div key={fam} className="dx-fam-b">
              <h3 id={famId(fam)}>{fam}</h3>
              {VERIFIERS.filter((v) => v.family === fam).map((v) => {
                const applied = byRule[v.code] ?? [];
                const counts: Partial<Record<Verdict, number>> = {};
                for (const r of applied) counts[r.verdict] = (counts[r.verdict] ?? 0) + 1;
                return (
                  <details key={v.code} id={v.code} className="dx-ver fold-phone" open>
                    <summary>
                      <code className="dx-vc">{v.code}</code>
                      <span className="dx-vt">{v.title}</span>
                      <span className="dx-vv">Version {v.version}</span>
                      <I name="chev" className="dx-vchev" />
                    </summary>
                    <p className="dx-vr">{v.rule}</p>
                    <dl className="dx-props">
                      <div>
                        <dt>Tolerance</dt>
                        <dd>{v.tolerance}</dd>
                      </div>
                      <div>
                        <dt>Calls</dt>
                        <dd>
                          <ul className="dx-calls">
                            {v.sources.map((s) => (
                              <li key={s}>
                                <code>{s}</code>
                              </li>
                            ))}
                          </ul>
                        </dd>
                      </div>
                      <div>
                        <dt>Applied</dt>
                        <dd>
                          {applied.length ? (
                            <>
                              <span className="dx-applied">
                                {applied.length} live ruling{applied.length === 1 ? "" : "s"}
                                {ORDER.filter((k) => counts[k]).map((k) => (
                                  <span key={k} className="dx-ac">
                                    <Dot v={k} />
                                    {counts[k]} {V[k].n.toLowerCase()}
                                  </span>
                                ))}
                              </span>
                              <span className="dx-alinks">
                                {applied.slice(0, 8).map((r, i) => (
                                  <span key={r.claimId}>
                                    {i ? ", " : ""}
                                    <a href={`/filings/${r.slug}#${r.claimId}`}>
                                      {r.issuer} claim {Number(r.claimId.replace(/^.*-c/, "")) || r.claimId}
                                    </a>
                                  </span>
                                ))}
                                {applied.length > 8 ? `, and ${applied.length - 8} more` : ""}.
                              </span>
                            </>
                          ) : (
                            <span className="dx-muted">Not applied in the current register: no filing makes this kind of claim yet.</span>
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

        <section id="rule-5" data-doc className="dx-s">
          <H2 rule="Rule 5">Exhibits</H2>
          <Cl n="5.1">Every call a verifier makes becomes an exhibit: the key-free URL or the RPC method and parameters, HTTP status, time in milliseconds, slot, a short excerpt of the response and the sha256 of the full response body.</Cl>
          <Cl n="5.2">Exhibits are lettered in one sequence per ruling page, in document order (Exhibit A, B, C). The calls inside an exhibit are numbered A.1, A.2.</Cl>
          <Cl n="5.3">Any reader can repeat a call. Coingecko calls need your own API key; Sworn never shows its own.</Cl>
        </section>

        <section id="rule-6" data-doc className="dx-s">
          <H2 rule="Rule 6">Seals on Solana devnet</H2>
          <Cl n="6.1">A ruling&apos;s hash is the sha256 of the canonical JSON (keys sorted, no whitespace) of its content: the verdict, the wording, the evidence and the transactions it cites. The time it was checked, the slot and the dollar prices are left out, so re-checking an unchanged ruling gives the same hash.</Cl>
          <Cl n="6.2">When rulings change, the hourly run builds a Merkle tree over all ruling hashes (leaf = sha256(&ldquo;leaf:&rdquo; + hash), node = sha256(&ldquo;node:&rdquo; + left + right), an odd node carried up) and the notary writes one memo with the Solana Memo program.</Cl>
          <h3 id="rule-6-memo">The memo formats</h3>
          <div className="code dx-codeblock">
            <div className="code-bar">
              <span>Memo text, one per seal</span>
            </div>
            <pre>
              <span className="c-k">sworn:v1:root</span>:&lt;merkle root&gt;:&lt;count&gt;:&lt;epoch hour&gt;{"\n"}
              <span className="c-k">sworn:v1:notice</span>:&lt;notice id&gt;:&lt;ruling hash&gt;{"\n"}
              <span className="c-k">sworn:v1:withdraw</span>:&lt;notice id&gt;:&lt;sha256 of the reason&gt;
            </pre>
          </div>
          <Cl n="6.3">Every notice is sealed when it is filed, not at the next hour, and so is every withdrawal and cure. When the ruling under an open notice changes, the notice is sealed again with the new hash and the earlier seals stay listed. Seals are on Solana devnet; nothing is written to mainnet.</Cl>
          <Cl n="6.4">All seals are written to Solana devnet. Mainnet seals need the operator&apos;s approval and a funded notary.</Cl>
          <h3 id="verify">Verify a seal yourself</h3>
          <Cl n="6.5">
            &ldquo;Verify in your browser&rdquo;, on every filing page, recomputes the hashes and the root with your browser&apos;s own crypto and reads the memo from devnet RPC directly.
            {seal ? ` The latest seal is ${seal.id}: ${fmtInt(seal.count)} rulings, written ${fmtDateTimeUtc(seal.at)}.` : ""}
          </Cl>
          <p>The same check by hand, with nothing taken from Sworn but the published files:</p>
          <ol className="dx-steps">
            <li>
              <b>Fetch the rulings.</b> <code className="c">GET /api/rulings/{"{slug}"}</code> returns each ruling with its hash and its Merkle proof: its leaf index and the sibling hashes, each marked left or right.
            </li>
            <li>
              <b>Recompute the hash.</b> Take the ruling&apos;s content as in 6.1, write it as canonical JSON and hash it with sha256. It must equal the ruling&apos;s hash.
            </li>
            <li>
              <b>Walk the proof.</b> Start from sha256(&ldquo;leaf:&rdquo; + hash), and at each step hash it with the sibling on the side the proof gives, as sha256(&ldquo;node:&rdquo; + left + right).
            </li>
            <li>
              <b>Compare with the memo.</b> The result must equal the root in the seal&apos;s memo. <code className="c">GET /api/seal</code> names the devnet transaction; read the memo from any Solana devnet RPC or explorer.
            </li>
          </ol>
        </section>

        <section id="rule-7" data-doc className="dx-s">
          <span id="notices" className="dx-alias" aria-hidden="true" />
          <H2 rule="Rule 7">Notices</H2>
          <Cl n="7.1">A notice is filed when a ruling asks the issuer for an explanation. Differs, Breached and Doesn&apos;t add up ask; Changed since filing asks only when a move crosses declared roles (Rule 3.6). Holds and Can&apos;t check never ask. Replies are free (Rule 9).</Cl>
          <Cl n="7.2">Notice text is built from the notice&apos;s fields, in plain ASCII, at most 270 characters: the issuer and who wrote the filing (the issuer, or Blockworks from public sources), the section, the finding, what is asked, and the link. It carries no tags.</Cl>
          <Cl n="7.3">A notice about a real issuer is checked by hand and sent to the issuer. Its post text is shown only 48 hours after that.</Cl>
          <Cl n="7.4">A notice is never deleted. When its ruling no longer stands, or a reviewer finds it wrong, it is withdrawn with the reason, and the withdrawal is sealed.</Cl>
          <Cl n="7.5">Every ruling and notice carries this line:</Cl>
          <blockquote className="dx-quote">{STANDING_DISCLAIMER}</blockquote>
        </section>

        <section id="sources" data-doc className="dx-s">
          <H2 rule="Rule 8">Data sources</H2>
          <p>
            <a href={CG_API}>Coingecko&apos;s API</a> (market endpoints, and on-chain endpoints powered by <a href={GT_SITE}>GeckoTerminal</a>) and Solana mainnet RPC. Calls go through a gate (at most 4 Coingecko calls in flight, 150 ms apart), back off on 429 and 5xx, time out at 8 s, and are cached per endpoint. Counts below are read from the agent&apos;s own log. Worker heartbeat: {health.at ? fmtDateTimeUtc(health.at) : "none yet"}.
          </p>
          <dl className="dx-facts sm">
            <div>
              <dt>Coingecko calls</dt>
              <dd>{fmtInt(cgCalls)}</dd>
            </div>
            <div>
              <dt>Answered from cache</dt>
              <dd>{fmtInt(cgCached)}</dd>
            </div>
            <div>
              <dt>Credits counted</dt>
              <dd>{fmtInt(stats.credits)}</dd>
            </div>
            <div>
              <dt>Solana RPC calls</dt>
              <dd>{fmtInt(rpcCalls)}</dd>
            </div>
          </dl>
          <h3 id="sources-cg">Coingecko endpoints</h3>
          <div className="tbl-wrap dx-tbl dx-cards">
            <table className="tbl">
              <caption className="dx-sr">Coingecko endpoints</caption>
              <thead>
                <tr>
                  <th scope="col">Endpoint</th>
                  <th scope="col" className="n">
                    Calls
                  </th>
                  <th scope="col" className="n">
                    Cached
                  </th>
                  <th scope="col" className="n">
                    Credits
                  </th>
                  <th scope="col">Last call</th>
                </tr>
              </thead>
              <tbody>
                {cg.map((r) => (
                  <tr key={r.endpoint}>
                    <td className="dx-ep">
                      <code>{r.endpoint}</code>
                    </td>
                    <td className="n" data-k="Calls">{fmtInt(r.calls)}</td>
                    <td className="n" data-k="Cached">{fmtInt(r.cached)}</td>
                    <td className="n" data-k="Credits">{fmtInt(r.credits)}</td>
                    <td className="dx-when" data-k="Last">
                      {r.last ? fmtDateTimeUtc(r.last) : ""} {r.lastStatus ? `(HTTP ${r.lastStatus})` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 id="sources-rpc">Solana RPC methods</h3>
          <div className="tbl-wrap dx-tbl dx-cards">
            <table className="tbl">
              <caption className="dx-sr">Solana RPC methods</caption>
              <thead>
                <tr>
                  <th scope="col">Method</th>
                  <th scope="col" className="n">
                    Calls
                  </th>
                  <th scope="col">Used for</th>
                </tr>
              </thead>
              <tbody>
                {rpc.map((r) => (
                  <tr key={r.endpoint}>
                    <td className="dx-ep">
                      <code>{r.endpoint}</code>
                    </td>
                    <td className="n" data-k="Calls">{fmtInt(r.calls)}</td>
                    <td className="dx-use">{RPC_USE[r.endpoint] ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Attribution />
        </section>

        <section id="reply" data-doc className="dx-s">
          <H2 rule="Rule 9">Explanations from issuers</H2>
          <Cl n="9.1">A notice asks the issuer to explain. It states what the filing says and what the data shows, and never alleges intent.</Cl>
          <Cl n="9.2">A notice about a real issuer is checked by hand and sent to the issuer before its post text is shown, and the post text stays hidden for 48 hours after that.</Cl>
          <Cl n="9.3">
            A reply is free. <ReplyHow lead="" />
          </Cl>
          <Cl n="9.4">A reply never changes a ruling; only the chain can.</Cl>
          <p>
            <Link className="tlink" href="/about#reply">
              How Sworn asks issuers to explain
              <I name="arrow" />
            </Link>
          </p>
        </section>

        <section id="limits" data-doc className="dx-s">
          <H2 rule="Rule 10">What Sworn cannot check</H2>
          <ul className="dx-clauses">
            <Li n="10.1">Movements, not reasons. An empty wallet may have a good explanation; a ruling asks, it does not accuse.</Li>
            <Li n="10.2">Off-chain facts: contracts, legal entities, market-maker terms without a declared wallet.</Li>
            <Li n="10.3">Who holds the keys of a multisig. Sworn reads the threshold and the voters only.</Li>
            <Li n="10.4">Indexing lag. Coingecko&apos;s on-chain data can trail the chain; RPC is the reference when they disagree, and both are shown.</Li>
            <Li n="10.5">Tolerance choices. Each verifier publishes its tolerance; a different one could change a ruling.</Li>
            <Li n="10.6">Claims the reader missed. They are not ruled at all. Rule 11 says how many.</Li>
            <Li n="10.7">Coingecko&apos;s total supply can lag burns. When it disagrees with the chain, the ruling says so and uses the chain.</Li>
          </ul>
        </section>

        <section id="eval" data-doc className="dx-s">
          <H2 rule="Rule 11">How the reader is evaluated</H2>
          <p>{ev?.note}</p>
          <div className="panel dx-eval">
            <div className="dx-eval-top">
              <span className="dx-big">{recall}%</span>
              <span>
                First run, unedited: <b>{ev?.totals?.found ?? 0}</b> of <b>{ev?.totals?.labelled ?? 0}</b> labelled claims found.
              </span>
            </div>
            <ul className="dx-bars">
              {(ev?.filings ?? []).map((f: any) => (
                <li key={f.slug}>
                  <span className="n">{index.find((m) => m.slug === f.slug)?.issuer ?? f.slug[0].toUpperCase() + f.slug.slice(1)}</span>
                  <span className="bar" aria-hidden="true">
                    <i style={{ width: `${Math.round(f.recall * 100)}%` }} />
                  </span>
                  <span className="v">
                    {f.found} of {f.labelled}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <h3 id="eval-rows">Every labelled claim</h3>
          <details className="fold-phone dx-fold" open>
            <summary>
              All {evRows} labelled claims
              <I name="chev" className="dx-vchev" />
            </summary>
            <div className="tbl-wrap dx-tbl dx-stack">
              <table className="tbl">
                <caption className="dx-sr">Every labelled claim</caption>
                <thead>
                  <tr>
                    <th scope="col">Label</th>
                    <th scope="col">Filing</th>
                    <th scope="col">What</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {(ev?.filings ?? []).flatMap((f: any) =>
                    f.rows.map((r: any) => (
                      <tr key={f.slug + r.id}>
                        <td data-k="Label">
                          <code>{r.id}</code>
                        </td>
                        <td data-k="Filing">{index.find((m) => m.slug === f.slug)?.issuer ?? f.slug}</td>
                        <td data-k="What">{r.what}</td>
                        <td data-k="Result">
                          <span className={`dx-res${r.result === "missed" ? " miss" : ""}`}>
                            <Dot c={r.result === "missed" ? "var(--v-cant)" : "var(--v-holds)"} />
                            {r.result}
                          </span>
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          </details>
        </section>

        <section id="api" data-doc className="dx-s">
          <H2 rule="Rule 12">The API</H2>
          <p>Plain JSON over HTTPS, no key and no account. Every ruling carries its hash, so another agent can check a token&apos;s filing without taking Sworn&apos;s word for it: recompute the hash, find it in the seal&apos;s leaves, and read the root from the devnet memo.</p>
          <p className="dx-note">Read routes are cached at the edge for the time shown, so &ldquo;Try it&rdquo; returns what every reader sees, not a fresh run.</p>
          {API.map((a) => (
            <div key={a.id} className="dx-api">
              <h3 id={a.id}>
                <span className={`dx-m m-${a.method.toLowerCase()}`}>{a.method}</span>
                <code>{a.shown}</code>
                {a.cache ? <span className="dx-cache">Cached {a.cache}</span> : null}
              </h3>
              <p>{a.does}</p>
              {a.note ? <p className="dx-note">{a.note}</p> : null}
              <ApiCall curl={a.curl} path={a.path} tryable={a.tryable} />
            </div>
          ))}
          <h3 id="api-planned">Planned, not live</h3>
          <p>An MCP server at /api/mcp with the tools list_filings, get_ruling, get_claim, get_notices, check_wallet and explain_verdict, and a paid ruling bundle over x402 at $0.01 in USDC on Solana. Neither is built yet.</p>
        </section>
      </DocsShell>
    </div>
  );
}
