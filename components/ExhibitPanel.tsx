"use client";
import { useEffect, useRef, useState } from "react";
import { STANDING_DISCLAIMER, type Exhibit, type Ruling } from "@/lib/core/types";
import { fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import { VERDICT_LONG, sourceName, ago, explorerTx, short } from "@/lib/view/ui";
import { Stamp } from "./Stamp";

export interface ClaimLite {
  id: string;
  section: string;
  sub?: string | null;
  quote: string;
  type: string;
}

function rpcBody(e: Exhibit) {
  return JSON.stringify({ jsonrpc: "2.0", id: 1, method: e.method, params: e.params });
}

function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        } catch {}
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}

function Call({ e, n, letter }: { e: Exhibit; n: number; letter: string }) {
  const http = e.source === "coingecko";
  const rpc = e.source === "solana-rpc";
  return (
    <div className="call">
      <div className="label">
        {letter}.{n} {e.label}
      </div>
      <div className="meta">
        {sourceName(e.source, e.url?.includes("devnet") ? "devnet" : undefined)}
        {e.status ? `, HTTP ${e.status}` : ""}
        {typeof e.ms === "number" ? `, ${e.ms} ms` : ""}
        {e.slot ? `, slot ${fmtInt(e.slot)}` : ""}
        {e.at ? `, ${fmtDateTimeUtc(e.at)}` : ""}
        {e.cached ? ", served from cache" : ""}
      </div>
      {http && e.url && (
        <>
          <pre className="code">GET {e.url}</pre>
          <div className="actions" style={{ marginTop: 8 }}>
            <Copy text={e.url} label="Copy URL" />
            <span className="tiny soft">Needs your own x-cg-pro-api-key header. Sworn never shows its key.</span>
          </div>
        </>
      )}
      {rpc && (
        <>
          <pre className="code">POST {e.url ?? "Solana RPC"}{"\n"}{rpcBody(e)}</pre>
          <div className="actions" style={{ marginTop: 8 }}>
            <Copy text={rpcBody(e)} label="Copy RPC body" />
          </div>
        </>
      )}
      {e.source === "arithmetic" && e.excerpt && <pre className="code">{e.excerpt}</pre>}
      {e.source !== "arithmetic" && e.excerpt && (
        <details style={{ marginTop: 8 }}>
          <summary className="tiny" style={{ cursor: "pointer", minHeight: 32, display: "inline-flex", alignItems: "center" }}>
            Response excerpt
          </summary>
          <pre className="code">{e.excerpt}</pre>
        </details>
      )}
      {e.sha256 && (
        <div className="meta">
          Response sha256 <code className="code">{e.sha256}</code>
        </div>
      )}
      {e.explorer && (
        <div className="meta">
          <a href={e.explorer}>Open on Solana Explorer</a>
        </div>
      )}
    </div>
  );
}

export function ExhibitPanel({
  claim,
  ruling,
  letter,
  slug,
  allowRerun,
  onClose,
  onRuling,
  stored,
  cluster,
}: {
  cluster?: string;
  claim: ClaimLite;
  ruling: Ruling;
  letter?: string;
  slug: string;
  allowRerun?: boolean;
  onClose: () => void;
  onRuling?: (r: Ruling) => void;
  stored?: Ruling | null;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const o = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = o;
      prev?.focus?.();
    };
  }, [onClose]);

  async function rerun() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/rerun", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug, claimId: claim.id }) });
      const j = await res.json();
      if (!res.ok) setMsg(j.error ?? "The re-run did not finish. Try again in a minute.");
      else {
        const r: Ruling = j.ruling;
        const before = ruling;
        const same = r.verdict === before.verdict && r.headline === before.headline;
        const slot = r.exhibits.find((e) => e.slot)?.slot;
        setMsg(
          j.live
            ? `Re-run finished. ${same ? "Same result." : `Result changed: ${VERDICT_LONG[before.verdict]} to ${VERDICT_LONG[r.verdict]}.`}${slot ? ` Read at slot ${fmtInt(slot)}.` : ""}`
            : j.reason ?? "Re-run finished with the stored ruling.",
        );
        onRuling?.(r);
      }
    } catch {
      setMsg("The re-run did not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const sect = `§${claim.section}${claim.sub ? claim.sub.startsWith("(") ? claim.sub : `(${claim.sub})` : ""}`;
  return (
    <>
      <div className="exhibit-backdrop" onClick={onClose} />
      <aside className={`exhibit v-${ruling.verdict}`} role="dialog" aria-modal="true" aria-label={letter ? `Exhibit ${letter}` : "Ruling detail"}>
        <span className="xp-staple" aria-hidden="true" />
        {letter ? (
          <span className="xp-tab" aria-hidden="true">
            Exhibit {letter}
          </span>
        ) : null}
        <div className="xp-scroll">
        <div className="tabhead">
          <div className="xp-cap">
            <p className="xp-title">{letter ? `Exhibit ${letter}` : "Ruling without exhibits"}</p>
            <p className="tiny soft">
              {sect}, claim {claim.id}, ruled under {ruling.rule} v{ruling.ruleVersion}
            </p>
          </div>
          <button ref={closeRef} type="button" className="btn btn-sm xp-close" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="quote">{claim.quote}</div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <Stamp verdict={ruling.verdict} id={claim.id} />
          <strong>{ruling.headline}</strong>
        </div>
        <dl style={{ marginTop: 16 }}>
          <dt>The filing says</dt>
          <dd>{ruling.said}</dd>
          <dt>The data shows</dt>
          <dd>{ruling.shows}</dd>
          {ruling.note && (
            <>
              <dt>Note</dt>
              <dd>{ruling.note}</dd>
            </>
          )}
          {ruling.tolerance && (
            <>
              <dt>Tolerance</dt>
              <dd>{ruling.tolerance}</dd>
            </>
          )}
          {ruling.delta?.usd !== undefined && (
            <>
              <dt>Size in USD</dt>
              <dd>${Math.abs(ruling.delta.usd).toLocaleString("en-US", { maximumFractionDigits: 0 })} at today's Coingecko price</dd>
            </>
          )}
          <dt>Checked</dt>
          <dd>
            {fmtDateTimeUtc(ruling.checkedAt)} ({ago(ruling.checkedAt)})
            {(() => {
              // Coingecko replies served from cache carry their own time; say how old the oldest one is
              const cg = ruling.exhibits.filter((e) => e.source === "coingecko" && e.cached && e.at).map((e) => e.at).sort()[0];
              return cg && cg < ruling.checkedAt ? <span className="xp-fresh">Coingecko data from {fmtDateTimeUtc(cg)} (cached).</span> : null;
            })()}
          </dd>
          <dt>Rule</dt>
          <dd>
            <a href={`/docs#${ruling.rule}`}>
              {ruling.rule} v{ruling.ruleVersion}
            </a>
          </dd>
          {ruling.explanationRequested && (
            <>
              <dt>Issuer</dt>
              <dd>Explanation requested in a public notice. A reply desk for issuers is planned; it is not built yet.</dd>
            </>
          )}
          {ruling.rulingHash && (
            <>
              <dt>Ruling hash</dt>
              <dd>
                <code className="code">{ruling.rulingHash}</code>
              </dd>
            </>
          )}
        </dl>
        {ruling.class === "existence" && <p className="note-box">Address exists; the stated role is not recorded anywhere Sworn can read on chain, so this is counted with Can&apos;t check, not with Holds.</p>}
        {ruling.class === "identity" && <p className="tiny soft">Identity check: it confirms which token the filing is about. It is counted apart from the substantive Holds.</p>}
        {ruling.moved && (
          <p className="small">
            Moved since the filing ({ruling.moved.since}): {ruling.moved.capped ? "at least " : ""}
            {ruling.moved.transfers} outgoing transfer{ruling.moved.transfers === 1 ? "" : "s"}, {Math.round(ruling.moved.tokens).toLocaleString("en-US")} tokens
            {typeof ruling.moved.usd === "number" ? `, about $${Math.abs(ruling.moved.usd).toLocaleString("en-US", { maximumFractionDigits: 0 })} at today's price` : ""}
            {ruling.moved.toDeclared ? `; ${Math.round(ruling.moved.toDeclared).toLocaleString("en-US")} of it to other declared wallets` : ""}. Source: Coingecko transfers.
          </p>
        )}
        {ruling.timeline && ruling.timeline.length > 0 && (
          <>
            <h3 style={{ fontSize: 17, marginTop: 20 }}>Timeline</h3>
            <table className="table small" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th>When (UTC)</th>
                  <th>Change</th>
                  <th>Counterparty</th>
                </tr>
              </thead>
              <tbody>
                {ruling.timeline.map((t) => (
                  <tr key={t.tx}>
                    <td>
                      <a href={explorerTx(t.tx, cluster)}>{t.at.slice(0, 16).replace("T", " ")}</a>
                    </td>
                    <td className="num">{(t.change > 0 ? "+" : "") + Math.round(t.change).toLocaleString("en-US")}</td>
                    <td style={{ overflowWrap: "anywhere" }}>
                      {t.kind === "burn" ? "Burned (no receiver)" : t.counterparty ? short(t.counterparty, 4) : "Not identified"}
                      {t.kind !== "burn" && t.counterpartyDeclared ? ` (declared: ${t.counterpartyDeclared})` : ""}
                      {t.via ? <span className="soft">, {t.via}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {ruling.error && <p className="note-box">{ruling.error}</p>}
        {stored && stored.rulingHash !== ruling.rulingHash && (
          <p className="tiny soft">
            This is a live check. The stored ruling from {fmtDateTimeUtc(stored.checkedAt)} said: {VERDICT_LONG[stored.verdict]}, {stored.headline}.
          </p>
        )}
        <h3 style={{ fontSize: 17, marginTop: 20 }}>{ruling.exhibits.length ? `The calls (${ruling.exhibits.length})` : "No call was made"}</h3>
        {ruling.exhibits.length === 0 && <p className="small soft">Nothing on chain or in Coingecko can settle this claim as written, so the register says so instead of guessing.</p>}
        {ruling.exhibits.map((e, i) => (
          <Call key={i} e={e} n={i + 1} letter={letter ?? "X"} />
        ))}
        {allowRerun && (
          <div style={{ marginTop: 16 }}>
            <div className="actions">
              <button type="button" className="btn btn-paper" disabled={busy} onClick={rerun}>
                {busy ? "Re-running…" : "Re-run this check"}
              </button>
            </div>
            <p className="tiny soft" role="status" aria-live="polite" style={{ marginTop: 8 }}>
              {msg ?? "Runs the same rule now against Coingecko and Solana mainnet. Capped per day."}
            </p>
          </div>
        )}
        <p className="tiny soft" style={{ marginTop: 18 }}>
          {STANDING_DISCLAIMER}
        </p>
        </div>
      </aside>
    </>
  );
}
