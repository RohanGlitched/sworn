import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import type { Featured } from "@/app/_lib/home";
import { I } from "@/components/ui/Icons";
import { Pill, V } from "@/components/ui/verdict";
import { explorerTx, short } from "@/lib/view/ui";
import { JourneyScroll } from "./JourneyScroll";

const fmt = (n: number, dp = 0) => n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const day = (iso: string) => new Date(iso.length === 10 ? iso + "T00:00:00Z" : iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

type Seal = { id: string; root: string; count: number; tx: string; cluster?: string } | null;

/**
 * One ruling's journey, told with the ruling the hero shows: the claim in the filing, the chain's
 * evidence, the burn or transfer it found, the verdict, and the ruling's leaf in the seal. Every
 * figure is the published ruling's own; the scenes change as the steps scroll past.
 */
export function Journey({ f, seal }: { f: Featured; seal: Seal }) {
  const burns = f.feed.filter((x) => x.icon === "flame");
  const calls = f.feed.filter((x) => x.icon !== "flame");
  const T = f.ticker;
  const amt = (t: string) => Number((t.match(/Burn ([\d,.]+)/) ?? [])[1]?.replace(/,/g, "")) || 0;
  const big = [...burns].sort((a, b) => amt(b.title) - amt(a.title))[0] ?? null;
  const num = f.cmp.kind === "num" ? f.cmp : null;

  const scenes: ReactNode[] = [
    // 1. the claim
    <div className="jsc" key="1">
      <div className="jsc-bar">
        <I name="doc" />
        <b>{f.issuer} filing</b>
        <span>{f.sect}</span>
        <span className="r">Filed {day(f.filedDate)}</span>
      </div>
      <blockquote className="jq">
        <q>{f.quote}</q>
      </blockquote>
      <div className="jsc-foot">
        <span className="chip">{f.claimId}</span>
        <span>Words checked against the filing before any ruling</span>
      </div>
    </div>,
    // 2. the chain's evidence
    <div className="jsc" key="2">
      <div className="jsc-bar">
        <I name="cube" />
        <b>Evidence, call by call</b>
        <span className="r">{f.exhibits} calls kept</span>
      </div>
      <ul className="jfeed">
        {calls.slice(0, 4).map((c, i) => (
          <li key={i}>
            <span className="ic" aria-hidden="true">
              <I name={c.icon} />
            </span>
            <span>
              <b>{c.title}</b>
              <span>{c.sub}</span>
            </span>
            <em>{c.right}</em>
          </li>
        ))}
      </ul>
    </div>,
    // 3. the burn or transfer
    <div className="jsc" key="3">
      <div className="jsc-bar">
        <I name="flame" />
        <b>{burns.length ? "What the chain recorded" : "What the chain shows"}</b>
        {f.slot ? <span className="r">slot {fmt(f.slot)}</span> : null}
      </div>
      {num ? (
        <div className="jcmp">
          <div className="jcmp-r">
            <span>Filing says</span>
            <b>{fmt(num.filed, num.dp)}</b>
            <em>{num.filedSub}</em>
          </div>
          <div className="jbar" role="img" aria-label={num.leftLabel}>
            <i style={{ "--w": `${Math.max(2, Math.min(100, num.leftPct))}%` } as CSSProperties} />
          </div>
          <div className="jcmp-r now">
            <span>Chain shows</span>
            <b>{fmt(num.now, num.dp)}</b>
            <em>{num.leftLabel}</em>
          </div>
          <p className="jcmp-d">{num.downLabel}</p>
        </div>
      ) : null}
      {burns.length ? (
        <ul className="jfeed tight">
          {[...burns].sort((a, b) => amt(b.title) - amt(a.title)).slice(0, 2).map((c, i) => (
            <li key={i}>
              <span className="ic hot" aria-hidden="true">
                <I name="flame" />
              </span>
              <span>
                <b>{c.title}</b>
                <span>{c.sub}</span>
              </span>
              <em>{c.right}</em>
            </li>
          ))}
        </ul>
      ) : null}
    </div>,
    // 4. the verdict
    <div className="jsc" key="4">
      <div className="jsc-bar">
        <I name="gavel" />
        <b>
          {f.rule} v{f.ruleVersion}
        </b>
        <span>{f.ruleTitle}</span>
        {f.tolerance ? <span className="r">tolerance {f.tolerance}</span> : null}
      </div>
      <div className="jver" style={{ "--c": V[f.verdict].c } as CSSProperties}>
        <Pill v={f.verdict} lg />
        <p>{f.headline}</p>
      </div>
      <div className="jsc-foot">
        <span>Decided by code, not by the model</span>
        <span className="mono">{f.claimId}</span>
      </div>
    </div>,
    // 5. the leaf in the seal
    <div className="jsc" key="5">
      <div className="jsc-bar">
        <I name="seal" />
        <b>{seal ? `Seal ${seal.id}` : "Seal"}</b>
        {seal ? <span className="r">{fmt(seal.count)} rulings</span> : null}
      </div>
      <div className="jtree">
        <div className="jleaf">
          <span>Leaf{f.proof ? ` ${fmt(f.proof.index)}` : ""}</span>
          <code>{short(f.rulingHash, 12)}</code>
        </div>
        {(f.proof?.steps ?? []).slice(0, 3).map((s, i) => (
          <div className="jnode" key={i}>
            <span>{s.side === "left" ? "Left" : "Right"} sibling</span>
            <code>{short(s.hash, 8)}</code>
          </div>
        ))}
        {f.proof && f.proof.steps.length > 3 ? <div className="jnode more">{f.proof.steps.length - 3} more steps</div> : null}
        {seal ? (
          <div className="jroot">
            <span>Root, in a Solana devnet memo</span>
            <code>{short(seal.root, 12)}</code>
          </div>
        ) : null}
      </div>
    </div>,
  ];

  const steps: { k: string; h: string; p: ReactNode }[] = [
    { k: "The claim", h: `${f.issuer} says it in the filing`, p: <>The reader lifts the exact words from the filing. Code then checks that those words, and any number in them, really appear there. A claim that fails the check is dropped before anything is ruled.</> },
    { k: "The evidence", h: "Sworn asks Coingecko and the chain", p: <>{fmt(f.exhibits)} calls are made for this one claim: {calls.slice(0, 3).map((c) => c.title).join("; ")}. Each keeps its time, slot and a hash of the reply.</> },
    { k: "The movement", h: num ? `${num.leftLabel} of the filed ${T}` : "What the chain shows today", p: num ? <>The filing counts {fmt(num.filed, 0)} {T}. The chain now counts {fmt(num.now, 0)}: {num.downLabel}.{big ? ` The largest burn, ${big.title.replace(/^Burn /, "")} on ${big.right}, is ${big.sub.split(",")[0]}.` : ""}</> : <>{f.shows}</> },
    { k: "The ruling", h: V[f.verdict].n, p: <>A fixed rule, {f.rule} version {f.ruleVersion}, compares the two and says {V[f.verdict].n.toLowerCase()}. {f.headline}.</> },
    { k: "The seal", h: f.proof ? `Leaf ${fmt(f.proof.index)} of ${fmt(seal?.count ?? 0)}` : "Sealed with the rest", p: <>The ruling is hashed and becomes a leaf in the Merkle tree whose root is written to Solana devnet. Change the ruling and the leaf, the path and the root no longer match.{seal?.tx ? <> <a className="ln" href={explorerTx(seal.tx, seal.cluster)}>See the memo</a>.</> : null}</> },
  ];

  return (
    <section className="sec journey" id="journey" aria-labelledby="jr-h">
      <div className="wrap">
        <div className="jr-head">
          <p className="jr-kick">One ruling, start to finish</p>
          <h2 className="h-section" id="jr-h">
            From a sentence in a filing to a leaf in a seal
          </h2>
        </div>
        <div className="jr" id="jr" data-step="1">
          <div className="jr-stage" aria-hidden="true">
            <div className="jr-rail">
              {steps.map((s, i) => (
                <span key={i} className="jr-dot" data-n={i + 1} />
              ))}
            </div>
            <div className="jr-scenes">
              {scenes.map((sc, i) => (
                <div key={i} className="jr-scene" data-n={i + 1}>
                  {sc}
                </div>
              ))}
            </div>
          </div>
          <ol className="jr-steps">
            {steps.map((s, i) => (
              <li key={i} data-j={i + 1} className="jr-step">
                <span className="jr-n">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <p className="jr-k">{s.k}</p>
                  <h3>{s.h}</h3>
                  <p className="jr-p">{s.p}</p>
                  <div className="jr-m">{scenes[i]}</div>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <p className="jr-more">
          <Link className="tlink" href={`/filings/${f.slug}#${f.claimId}`}>
            Open this ruling with its evidence <I name="arrow" />
          </Link>
        </p>
      </div>
      <JourneyScroll id="jr" />
    </section>
  );
}
