import type { CSSProperties } from "react";
import type { DemoRun } from "@/lib/core/demo";
import { STAGE_AMOUNT } from "@/lib/core/demo";
import type { Verdict } from "@/lib/core/types";
import { I, type IconName } from "@/components/ui/Icons";
import { Pill, V } from "@/components/ui/verdict";
import { short } from "@/lib/view/ui";
import { InView } from "./InView";

type Entry = { at: string; action: string; outputs: string; calls: number; credits: number; inputTokens: number; outputTokens: number; runId: string } | null;
export interface Pipeline {
  runId: string;
  read: Entry;
  extract: Entry;
  guard: Entry;
  price: Entry;
  rule: Entry;
  seal: Entry;
  tally: { v: Verdict; n: number }[];
}
interface Stat {
  n: number;
  median: number;
  p90: number;
}

const fmt = (n: number) => n.toLocaleString("en-US");
const hms = (iso: string) => new Date(iso).toISOString().slice(11, 19);
const hm = (iso: string) => new Date(iso).toISOString().slice(11, 16);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const sec = (ms: number) => (ms / 1000).toFixed(2) + " s";

export function AgentFeature({
  issuer,
  model,
  p,
  sealId,
  sealCount,
  sealTx,
  sealRoot,
  latency,
  run,
  nextDaily,
  lastHourly,
  wallets,
}: {
  issuer: string;
  model: string;
  p: Pipeline | null;
  sealId: string | null;
  sealCount: number;
  sealTx: string;
  sealRoot: string;
  latency: { runs: number; detect: Stat; notice: Stat; seal: Stat; cureDetect: Stat } | null;
  run: DemoRun | null;
  nextDaily: string | null;
  lastHourly: { at: string; ms: number | null; filings: number | null } | null;
  wallets: { wallets: number; filings: number };
}) {
  const steps: { ic: IconName; n: string; a: string; w: string; sub?: string; pills?: { v: Verdict; n: number }[]; tb: string; ts: string }[] = [];
  if (p?.read) steps.push({ ic: "doc", n: "Read", a: "Clerk", w: `Stored ${issuer}'s filing: ${p.read.outputs}`, sub: "Swept from the Blockworks register, kept because its Coingecko platform is Solana", tb: hms(p.read.at), ts: day(p.read.at).replace(/ \d{4}$/, "") });
  if (p?.extract)
    steps.push({
      ic: "spark",
      n: "Extract",
      a: "Reader, guard",
      w: `${p.extract.outputs}, each with its exact quote`,
      sub: `${model}, ${fmt(p.extract.inputTokens)} tokens in, ${fmt(p.extract.outputTokens)} out.${p.guard ? ` Guard: ${p.guard.outputs}.` : ""}`,
      tb: hms(p.extract.at),
      ts: "UTC",
    });
  if (p?.rule) {
    const verifyMs = p.price ? Date.parse(p.rule.at) - Date.parse(p.price.at) : null;
    steps.push({
      ic: "cube",
      n: "Verify",
      a: "Examiner",
      w: `${fmt(p.rule.calls)} calls to Solana mainnet and Coingecko`,
      sub: `${p.price ? `${p.price.outputs} from /simple/price in one call; ` : ""}${p.rule.credits} Coingecko credits for the filing`,
      tb: verifyMs != null ? (verifyMs / 1000).toFixed(1) + " s" : hms(p.rule.at),
      ts: p.price ? hms(p.price.at) : "UTC",
    });
    const total = p.tally.reduce((s, t) => s + t.n, 0);
    steps.push({ ic: "gavel", n: "Rule", a: "Examiner", w: `${total} rulings, each by a fixed, versioned rule`, pills: p.tally, tb: hms(p.rule.at), ts: "UTC" });
  }
  if (p?.seal && p.rule && sealId)
    steps.push({
      ic: "seal",
      n: "Seal",
      a: "Notary",
      w: /nothing to seal/.test(p.seal.action) ? `Root ${short(sealRoot, 8)} already sealed in ${sealId}` : `Sealed the register as ${sealId}`,
      sub: `${fmt(sealCount)} rulings in one Solana devnet memo, tx ${short(sealTx, 6)}`,
      tb: `+${(() => { const d = Date.parse(p.seal.at) - Date.parse(p.rule.at); return d < 1000 ? d + " ms" : d < 60_000 ? (d / 1000).toFixed(1) + " s" : Math.floor(d / 60_000) + " min " + Math.round((d % 60_000) / 1000) + " s"; })()}`,
      ts: hms(p.seal.at),
    });

  const max = latency ? Math.max(6000, Math.ceil(latency.seal.median / 1000 + 1) * 1000) : 6000;
  const marks = latency
    ? [
        { k: "Seen", v: latency.detect.median, c: "var(--tx-2)", cls: "first" },
        { k: "Notice filed", v: latency.notice.median, c: "var(--v-breached)", cls: "" },
        { k: "Sealed", v: latency.seal.median, c: "var(--accent-tx)", cls: "" },
      ]
    : [];
  return (
    <section className="sec glow-top" id="agent" aria-labelledby="agent-h">
      <div className="wrap">
        <div className="sec-head">
          <h2 className="h-section" id="agent-h">
            An agent that never stops checking
          </h2>
          <p className="lede">Each hour every stored claim is ruled again against the chain; the model reads a filing only once. Between runs a watcher reads the wallets issuers declare, and on Sworn&apos;s demonstration token a broken lock becomes a sealed notice in seconds.</p>
        </div>

        <div className="panel frag">
          <div className="frag-run">
            <div className="panel-bar">
              <span className="dot-live" aria-hidden="true" />
              <strong>{issuer}</strong>
              <span className="muted mono">{p?.runId ?? ""}</span>
              <span className="r">{p?.rule ? `${day(p.rule.at)}, ${hm(p.rule.at)} UTC` : ""}</span>
            </div>
            {steps.length ? (
              <ol className="steps" aria-label={`The agent's last pass over ${issuer}'s filing`}>
                {steps.map((s) => (
                  <li className="step" key={s.n}>
                    <span className="ic" aria-hidden="true">
                      <I name={s.ic} />
                      <i className="ok" />
                    </span>
                    <span className="nm">
                      {s.n}
                      <small>{s.a}</small>
                    </span>
                    <span className="what">
                      {s.w}
                      {s.sub ? <span className="sub">{s.sub}</span> : null}
                      {s.pills?.length ? (
                        <span className="pills">
                          {s.pills.map((x) => (
                            <Pill key={x.v} v={x.v} label={`${x.n} ${V[x.v].n}`} />
                          ))}
                        </span>
                      ) : null}
                    </span>
                    <span className="tm">
                      <b>{s.tb}</b>
                      {s.ts}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="empty">
                <b>No pass logged yet</b>The agent log has no run for this filing.
              </div>
            )}
            <div className="frag-foot">
              <span>
                <I name="clock" />
                Hourly runs start at :05 UTC{lastHourly?.ms ? `; the last took ${Math.max(1, Math.round(lastHourly.ms / 60000))} min` : ""}
              </span>
              {nextDaily ? <span>Daily sweep for new filings, {hm(nextDaily)} UTC</span> : null}
            </div>
          </div>
          <div className="frag-watch">
            <div className="panel-bar">
              <strong>Watcher</strong>
              <span className="muted">staged breach on devnet</span>
              {latency ? <span className="r">median of {latency.runs} runs</span> : null}
            </div>
            {latency ? (
              <>
                <div className="lat">
                  <div className="lat-big">
                    <span className="n">{sec(latency.seal.median)}</span>
                    <span className="l">from a broken lock to a sealed notice</span>
                  </div>
                  <div className="track" id="track" style={{ "--w": `${(latency.seal.median / max) * 100}%` } as CSSProperties} aria-hidden="true">
                    <span className="rail" />
                    <span className="fill" />
                    {marks.map((m) => (
                      <span key={m.k} className={`m ${m.cls}`} style={{ left: `${(m.v / max) * 100}%`, "--c": m.c, "--t": (m.v / latency.seal.median).toFixed(3) } as CSSProperties}>
                        <span className="lb">{m.k}</span>
                        <span className="pt" />
                        <span className="vv">{sec(m.v)}</span>
                      </span>
                    ))}
                    <span className="axis">
                      {Array.from({ length: max / 1000 + 1 }, (_, s) => (
                        <span key={s}>{s} s</span>
                      ))}
                    </span>
                  </div>
                  <InView id="track" />
                  <div className="lat-tbl" role="table" aria-label="Measured latency, from the breach's confirmation">
                    <div className="tr th" role="row">
                      <span role="columnheader">From the breach&apos;s confirmation</span>
                      <span role="columnheader">Median</span>
                      <span role="columnheader">p90</span>
                    </div>
                    {(
                      [
                        ["Watcher sees the change", latency.detect],
                        ["Notice filed", latency.notice],
                        ["Seal confirms", latency.seal],
                        ["Cure seen", latency.cureDetect],
                      ] as [string, Stat][]
                    ).map(([k, x]) => (
                      <div className="tr" role="row" key={k}>
                        <span role="cell">{k}</span>
                        <span role="cell">{sec(x.median)}</span>
                        <span role="cell">{sec(x.p90)}</span>
                      </div>
                    ))}
                  </div>
                </div>
                {run?.confirmedAt && run.ms ? (
                  <div className="events">
                    <div className="eh">
                      <span>Last run {run.id}</span>
                      <span>{day(run.sentAt ?? run.confirmedAt)}</span>
                    </div>
                    {(
                      [
                        ["var(--v-breached)", `${fmt(STAGE_AMOUNT)} EXHBT leave the locked team wallet`, hms(run.confirmedAt)],
                        ["var(--tx-2)", `Watcher sees it by ${run.detectedBy ?? "subscription"}`, run.ms.detect != null ? "+" + sec(run.ms.detect) : ""],
                        ["var(--v-breached)", `Ruled Breached, notice ${run.noticeId ?? ""} filed`, run.ms.notice != null ? "+" + sec(run.ms.notice) : ""],
                        ["var(--accent-tx)", "Notice sealed on Solana devnet", run.ms.seal != null ? "+" + sec(run.ms.seal) : ""],
                        ...(run.curedAt ? [["var(--v-holds)", `Tokens back, ruled ${V[(run.cureVerdict as Verdict) ?? "holds"]?.n ?? "Holds"} again`, hms(run.curedAt)]] : []),
                      ] as [string, string, string][]
                    ).map(([c, t, tm]) => (
                      <div className="ev" key={t}>
                        <i className="d" style={{ "--c": c } as CSSProperties} aria-hidden="true" />
                        <span>{t}</span>
                        <span className="t">{tm}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </>
            ) : (
              <div className="empty">
                <b>No run measured yet</b>The first staged breach will set these numbers.
              </div>
            )}
          </div>
        </div>

        <div className="trio">
          <div>
            <h3>
              <I name="clock" />
              Re-checked every hour
            </h3>
            <p>
              Hourly runs start at :05 UTC and re-rule each filing whose last ruling is old or on an older rule version, oldest first; new filings are swept daily and read once by the model.
              {lastHourly?.filings && lastHourly.ms ? (
                <>
                  {" "}
                  The last completed run re-ruled <b>{lastHourly.filings} filings in {Math.max(1, Math.round(lastHourly.ms / 60000))} minutes</b>.
                </>
              ) : null}
            </p>
          </div>
          <div>
            <h3>
              <I name="eye" />
              Declared wallets, watched
            </h3>
            <p>
              <b>{wallets.wallets} wallets</b> declared across {wallets.filings} filings. Between runs a read-only watcher follows their token accounts, and a move re-rules the claim that names the wallet.
            </p>
          </div>
          <div>
            <h3>
              <I name="seal" />
              Sealed, then published
            </h3>
            <p>Rulings are staged, sealed as one Merkle root in a Solana devnet memo, then published together, so the register and its seal always match. Anyone can recompute the root.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
