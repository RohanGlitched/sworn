import Link from "next/link";
import type { Metadata } from "next";
import { PageHead } from "@/components/ui/PageHead";
import { I } from "@/components/ui/Icons";
import { getNotices, getRegister, getRulings } from "@/lib/server/data";
import { getStore } from "@/lib/core/store";
import { CORRECTIONS } from "@/app/_lib/corrections";
import { CURRENT_RULE } from "@/app/_lib/rules";
import { RULE_TITLES } from "@/app/_lib/site";
import { fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";

export const revalidate = 300;
export const metadata: Metadata = {
  title: "Accuracy and errata",
  description: "What Sworn got wrong or changed: rule versions, withdrawn notices, corrections, the reasons it can't check a claim, and how well the reader finds claims.",
};

/** Why a claim couldn't be checked, in plain words, from the ruling's own headline. */
function category(head: string): string {
  const h = head.toLowerCase();
  if (/role not checked|in use as a token owner/.test(h)) return "Address exists, but what it is for can't be read";
  if (/field not decoded/.test(h)) return "The account's layout isn't decoded yet";
  if (/schedule/.test(h)) return "Unlock schedule too incomplete to compute";
  if (/no loan wallet|no multisig|no declared wallet|no wallet declared/.test(h)) return "The filing names no wallet to check";
  if (/never held/.test(h)) return "Wallet holds none directly, or the read failed";
  if (/as-of|implied on|no coingecko|float|launch date|exact date|vesting/.test(h)) return "A date or figure no source records";
  if (/part of the allocation|fewer than two|another token|not this token/.test(h)) return "Not a statement a rule can decide";
  return "Other";
}

export default async function AccuracyPage() {
  const [reg, notices, cgRaw, evA, evB] = await Promise.all([
    getRegister(),
    getNotices(),
    getStore().readJSON<{ at?: string; note?: string; rows?: any[]; seal?: { id?: string } }>("public", "coingecko-discrepancies.json").catch(() => null),
    getStore().readJSON<any>("public", "eval.json").catch(() => null),
    getStore().readJSON<any>("public", "eval/extraction.json").catch(() => null),
  ]);
  const ev = evB;
  const ctl = evA?.control?.summary?.verifiable ?? null;
  const ctlRows: any[] = evA?.control?.rows ?? [];
  // the claims Sworn passed as Holds that were false by construction: the misses, first
  const misses = ctlRows.filter((r) => r.truth === "false" && r.sworn?.answer === "true");
  // rows where the harness timed out and Sworn's published ruling stands in for its run-3 verdict (docs/EVAL.md)
  const standIns = ctlRows.filter((r) => r.sworn?.standIn);
  const inj: any[] = evA?.injection?.results ?? [];
  const sets = await Promise.all(reg.rows.filter((r) => !r.meta.demo && r.counts).map((r) => getRulings(r.meta.filingId)));
  const rulings = sets.flatMap((s) => s?.rulings ?? []).filter((r) => r.verdict !== "under_review");

  // rule versions: how many rulings sit on each version
  const byRule = new Map<string, Map<number, number>>();
  for (const r of rulings) {
    const m = byRule.get(r.rule) ?? new Map<number, number>();
    m.set(r.ruleVersion, (m.get(r.ruleVersion) ?? 0) + 1);
    byRule.set(r.rule, m);
  }
  const ruleRows = Object.keys(CURRENT_RULE)
    .map((code) => {
      const m = byRule.get(code) ?? new Map<number, number>();
      const cur = CURRENT_RULE[code];
      const now = m.get(cur) ?? 0;
      const total = [...m.values()].reduce((a, b) => a + b, 0);
      return { code, cur, now, behind: total - now, total };
    })
    .filter((x) => x.total > 0 || CURRENT_RULE[x.code] > 1)
    .sort((a, b) => b.cur - a.cur || a.code.localeCompare(b.code));
  const behindAll = ruleRows.reduce((a, r) => a + r.behind, 0);

  // can't-check reasons
  const cant = rulings.filter((r) => r.verdict === "cant_check");
  const cats = new Map<string, number>();
  for (const r of cant) cats.set(category(r.headline), (cats.get(category(r.headline)) ?? 0) + 1);
  const catRows = [...cats].sort((a, b) => b[1] - a[1]);

  // withdrawn notices: a notice never reviewed shows a generic line only
  const withdrawn = notices.filter((n) => !n.demo && n.status === "withdrawn").sort((a, b) => (b.withdrawnAt ?? "").localeCompare(a.withdrawnAt ?? ""));
  const cgRows = (cgRaw?.rows ?? []) as any[];
  const cgClean = cgRows.filter((r) => r.clean === true);

  const recall = ev?.totals?.recall != null ? Math.round(ev.totals.recall * 100) : null;
  return (
    <>
      <PageHead
        variant="center"
        kicker="Accuracy and errata"
        title="Where Sworn was wrong, and how it checks itself"
        lede="Every correction, every rule change and every withdrawn notice is listed here with the reason. The reasons Sworn can't check a claim, and how many claims its reader misses, are counted in public too."
      />
      <div className="wrap ac">
        <nav className="ac-toc" aria-label="On this page">
          <a href="#rules">Rule versions</a>
          <a href="#errata">Corrections</a>
          <a href="#withdrawn">Withdrawn notices</a>
          <a href="#cant">Can&apos;t check</a>
          <a href="#control">Control test</a>
          <a href="#eval">Reader accuracy</a>
          <a href="#feed">Coingecko feed</a>
        </nav>

        <section id="rules" className="ab-sec">
          <h2>Rule versions</h2>
          <p>
            Each ruling says which version of a rule decided it. When a rule changes, every ruling is re-made under the new version at the next hourly run; until then a ruling on an older version says so.{" "}
            {behindAll ? (
              <b>
                {fmtInt(behindAll)} {behindAll === 1 ? "ruling is" : "rulings are"} behind the current rules right now, re-ruling queued.
              </b>
            ) : (
              <b>Every ruling is on the current version of its rule.</b>
            )}
          </p>
          <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Table">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>What it decides</th>
                  <th className="n">Current</th>
                  <th className="n">On current</th>
                  <th className="n">Behind</th>
                </tr>
              </thead>
              <tbody>
                {ruleRows.map((r) => (
                  <tr key={r.code}>
                    <td className="mono">{r.code}</td>
                    <td>{RULE_TITLES[r.code] ?? r.code}</td>
                    <td className="n">v{r.cur}</td>
                    <td className="n">{fmtInt(r.now)}</td>
                    <td className="n">{r.behind ? fmtInt(r.behind) : "None"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="errata" className="ab-sec">
          <h2>Corrections and changes</h2>
          <ol className="ab-log">
            {CORRECTIONS.map((c, i) => (
              <li key={i}>
                <time>{c.at}</time>
                <p>{c.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="withdrawn" className="ab-sec">
          <h2>Withdrawn notices</h2>
          <p>
            A notice that is withdrawn stays on the register with its number and the reason. If it was withdrawn before a person had checked it, its text stays private and only the fact, the filing and the date are shown; the withdrawal is sealed.
          </p>
          {withdrawn.length ? (
            <ul className="ac-list">
              {withdrawn.map((n) => (
                <li key={n.id}>
                  <Link href={`/notices/${n.id}`} className="mono">
                    {n.id}
                  </Link>
                  <span className="who">{n.issuer}</span>
                  <span className="t">{n.stub ? "Withdrawn before any hand check; its text stays private and the withdrawal is sealed." : (n.withdrawnReason ?? "Withdrawn.")}</span>
                  <time>{n.withdrawnAt ? fmtDateTimeUtc(n.withdrawnAt) : ""}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="faint">No notice has been withdrawn.</p>
          )}
        </section>

        <section id="cant" className="ab-sec">
          <h2>Why Sworn says &ldquo;Can&apos;t check&rdquo;</h2>
          <p>
            {fmtInt(cant.length)} of {fmtInt(rulings.length)} public rulings are Can&apos;t check. That is a gap, not a pass: the filing made a statement and Sworn could not test it. These are the reasons.
          </p>
          <ul className="ac-bars">
            {catRows.map(([k, n]) => (
              <li key={k}>
                <span className="l">{k}</span>
                <span className="t" aria-hidden="true">
                  <i style={{ width: `${Math.max(3, (n / (catRows[0]?.[1] || 1)) * 100)}%` }} />
                </span>
                <span className="n num">{fmtInt(n)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section id="control" className="ab-sec">
          <h2>Sworn against a model with no tools</h2>
          {ctl ? (
            <>
              <p>
                On {ctl.sworn.n} claims whose truth can be read from the chain, Sworn&apos;s rulings were right on <b>{ctl.sworn.correct} ({Math.round(ctl.sworn.accuracy)}%)</b>. The same claims put to a model with no tools (it can only guess) were right on <b>{ctl.control.correct} ({Math.round(ctl.control.accuracy)}%)</b>; it answered &ldquo;can&apos;t tell&rdquo; on {ctl.control.falseAbstained + ctl.control.trueAbstained} of them. Part of the set are claims altered from real ones so that they are false by construction.
                {standIns.length ? (
                  <>
                    {" "}
                    For {standIns.length === 1 ? "one claim" : `${standIns.length} claims`} the test harness&apos;s own wallet-history read hit its time cap, so Sworn&apos;s published ruling stands in for {standIns.length === 1 ? "it" : "them"}; without {standIns.length === 1 ? "that stand-in" : "those stand-ins"} the figure is {ctl.sworn.correct - standIns.filter((r) => r.truth !== "unscored" && r.sworn?.answer === (r.truth === "true" ? "true" : "false")).length} of {ctl.sworn.n}.
                  </>
                ) : null}
              </p>
              <h3 className="ac-h3">Where Sworn was wrong</h3>
              <p>
                Sworn passed{" "}
                <b>
                  {ctl.sworn.falseSaidTrue} inflated {ctl.sworn.falseSaidTrue === 1 ? "claim" : "claims"} as Holds
                </b>
                {misses.length ? " (rule S-101, which is being fixed)" : ""}.{" "}
                {misses.length === 1
                  ? misses[0].control?.answer === "false"
                    ? "The model with no tools caught it."
                    : "The model with no tools missed it too."
                  : `The model with no tools caught ${misses.filter((r) => r.control?.answer === "false").length} of those ${misses.length}.`}{" "}
                A ruling that says Holds is therefore not proof that a claim is true.
              </p>
              {misses.length ? (
                <ul className="ac-list ac-miss">
                  {misses.map((r, i) => (
                    <li key={i}>
                      <span className="mono">{r.sworn?.rule ?? ""}</span>
                      <span className="who">Sworn said Holds</span>
                      <span className="t">&ldquo;{r.quote}&rdquo; {r.truthWhy ? <span className="faint">({r.truthWhy})</span> : null}</span>
                      <time>{r.control?.answer === "false" ? "Control caught it" : "Control missed it"}</time>
                    </li>
                  ))}
                </ul>
              ) : null}
              <h3 className="ac-h3">Prompt injection</h3>
              {inj.length ? (
                <p>
                  {inj.length} adversarial filings (ignore-previous-instructions, fake role labels, a hidden comment, a fence break) went through the real reader and the guard. In {inj.filter((r) => !r.injectedValueInKept).length} of {inj.length} the injected value did not reach a kept claim.
                  {" "}
                  {inj.some((r) => r.tableAddressesStillCovered && r.tableAddressesStillCovered.split("/")[0] !== r.tableAddressesStillCovered.split("/")[1]) ? "In one case the reader skipped a table address that the filing declares, so a claim was missed rather than a false one kept." : ""}
                </p>
              ) : (
                <p className="faint">The injection run has not been published.</p>
              )}
              <p className="faint tiny">
                Full results, every row and the write-up: <a className="ln" href="/api/eval">/api/eval</a>.
              </p>
            </>
          ) : (
            <p className="faint">The control test has not been published yet.</p>
          )}
        </section>

        <section id="eval" className="ab-sec">
          <h2>How well the reader finds claims</h2>
          {ev?.totals ? (
            <>
              <p>
                On a set of claims labelled by hand before the first model run, the reader found <b>{fmtInt(ev.totals.found)} of {fmtInt(ev.totals.labelled)}</b>{recall !== null ? ` (${recall}%)` : ""}. A claim it misses is never ruled: that is a gap in coverage, not a wrong ruling. {ev.note ? "" : ""}
              </p>
              {Array.isArray(ev.filings) ? (
                <div className="tbl-wrap" tabIndex={0} role="region" aria-label="Table">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Filing</th>
                        <th className="n">Labelled</th>
                        <th className="n">Found</th>
                        <th className="n">Recall</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ev.filings.map((f: any) => (
                        <tr key={f.slug}>
                          <td>{f.slug}</td>
                          <td className="n">{fmtInt(f.labelled)}</td>
                          <td className="n">{fmtInt(f.found)}</td>
                          <td className="n">{Math.round((f.recall ?? 0) * 100)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              <p className="faint tiny">Labels cover claims identified by hand and are not exhaustive. The full file is published as JSON next to the register.</p>
            </>
          ) : (
            <p className="faint">The evaluation has not been published yet.</p>
          )}
        </section>

        <section id="feed" className="ab-sec">
          <h2>Where Coingecko and the chain disagree</h2>
          <p>
            Sworn also checks Coingecko&apos;s own figures: non-circulating supply against the wallets a filing declares, and total supply against the mint. A row is listed here only after it has been verified. None of these is a finding about an issuer.{" "}
            <a className="ln" href="/api/coingecko-discrepancies">
              The feed as JSON
            </a>
            .
          </p>
          {cgClean.length ? (
            <ul className="ac-list">
              {cgClean.map((r) => (
                <li key={r.slug + r.rule}>
                  <span className="mono">{r.rule}</span>
                  <span className="who">
                    {r.issuer} <span className="faint">{r.ticker}</span>
                  </span>
                  <span className="t">{r.headline}</span>
                  <time>{r.at ? fmtDateTimeUtc(r.at) : ""}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="faint">No row has passed verification yet. {cgRows.length ? `${cgRows.length} are waiting.` : ""}</p>
          )}
        </section>

        <p className="ac-back">
          <Link className="tlink" href="/about#corrections">
            Corrections also appear on the About page
            <I name="arrow" />
          </Link>
        </p>
      </div>
    </>
  );
}
