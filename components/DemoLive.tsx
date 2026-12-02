"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DemoRun } from "@/lib/core/demo";
import { explorerTx } from "@/lib/view/ui";

interface Stat {
  n: number;
  median: number;
  p90: number;
  max: number;
  min: number;
}
interface Status {
  worker: { at: string; ageSeconds: number | null; online: boolean; current: string | null; watcher: any } | null;
  slot: { ok: boolean; why: string; nextAt?: string };
  pending: { id: string; at: string; status: string; runId?: string; why?: string }[];
  runs: DemoRun[];
  latency: { runs: number; host?: string | null; definition: string; detect: Stat | null; detectFromSend?: Stat | null; notice: Stat | null; seal: Stat | null; cureDetect: Stat | null } | null;
}

const s1 = (ms?: number) => (typeof ms === "number" ? `${(ms / 1000).toFixed(1)} s` : "…");
const t = (iso?: string) => (iso ? iso.slice(11, 19) + " UTC" : "");

export function DemoLive() {
  const [st, setSt] = useState<Status | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/demo/status", { cache: "no-store" });
      if (r.ok) setSt(await r.json());
    } catch {}
  }, []);

  const active = !!st && (st.pending.length > 0 || (st.runs[0] && !st.runs[0].cureRuledAt && !st.runs[0].error && Date.now() - Date.parse(st.runs[0].sentAt ?? st.runs[0].requestedAt ?? "0") < 15 * 60_000));
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(load, active ? 2500 : 30_000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [st, active, load]);

  async function stage() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/demo/stage", { method: "POST" });
      const j = await r.json();
      if (j.queued) setMsg("Queued. The worker picks it up within a few seconds; the steps below fill in as they happen.");
      else setMsg(j.error ?? j.why ?? "Not queued.");
      await load();
    } catch {
      setMsg("The request did not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  const run = st?.runs[0];
  const online = st?.worker?.online;
  const lat = st?.latency;
  return (
    <div className="paper paper-pad" style={{ marginTop: 20 }}>
      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontWeight: 700 }}>Stage the breach</div>
          <div className="tiny soft" role="status" aria-live="polite">
            {!st ? "Reading the worker's status…" : online ? `Worker online (heartbeat ${st.worker!.ageSeconds} s ago), watcher ${st.worker!.watcher?.mode ?? "off"}.` : "The worker is not answering right now, so a staging can't start."}{" "}
            {st && !st.slot.ok ? `${st.slot.why}${st.slot.nextAt ? ` Next slot ${t(st.slot.nextAt)}.` : ""}` : ""}
          </div>
        </div>
        <button type="button" className="btn primary" disabled={busy || !online || !st?.slot.ok || active} onClick={stage}>
          {busy ? "Queuing…" : active ? "Running…" : "Stage the breach"}
        </button>
      </div>
      {msg && (
        <p className="small" style={{ marginTop: 10 }}>
          {msg}
        </p>
      )}
      {run && (
        <div style={{ marginTop: 18 }}>
          <div className="small soft" style={{ fontWeight: 600 }}>
            Latest run {run.id} ({run.trigger.replace(/^trigger: /, "")})
          </div>
          <ol className="steps" style={{ marginTop: 8 }}>
            <li>
              <div className="who">Breach sent</div>
              <div className="small">{run.stageTx ? <>5,000,000 EXHBT team → exchange, confirmed {t(run.confirmedAt)}: <a href={explorerTx(run.stageTx, "devnet")}>transaction</a></> : "waiting"}</div>
            </li>
            <li>
              <div className="who">Watcher saw it</div>
              <div className="small">{run.detectedAt ? `${run.ms?.detect === 0 && typeof run.ms?.detectFromSend === "number" ? `${s1(run.ms.detectFromSend)} after sending, before the sender's own confirmation came back` : `${s1(run.ms?.detect)} after confirmation`}, by ${run.detectedBy === "subscription" ? "the account subscription" : "the poll"}` : "waiting"}</div>
            </li>
            <li>
              <div className="who">Ruled and filed</div>
              <div className="small">
                {run.noticeId ? (
                  <>
                    W-202 ruled {run.verdict}; <Link href={`/notices/${run.noticeId}`}>notice {run.noticeId}</Link> filed {s1(run.ms?.notice)} after confirmation
                  </>
                ) : run.ruledAt ? `ruled ${run.verdict}` : "waiting"}
              </div>
            </li>
            <li>
              <div className="who">Sealed on devnet</div>
              <div className="small">{run.sealTx ? <>memo confirmed {s1(run.ms?.seal)} after the breach confirmed: <a href={explorerTx(run.sealTx, "devnet")}>transaction</a></> : "waiting"}</div>
            </li>
            <li>
              <div className="who">Cured</div>
              <div className="small">
                {run.cureTx ? (
                  <>
                    tokens back at {t(run.curedAt)} (<a href={explorerTx(run.cureTx, "devnet")}>transaction</a>)
                    {run.cureVerdict ? `; W-202 ruled ${run.cureVerdict}, the notice was withdrawn` : ""}
                    {run.withdrawalSealTx ? (
                      <>
                        {" "}
                        and the withdrawal sealed (<a href={explorerTx(run.withdrawalSealTx, "devnet")}>transaction</a>)
                      </>
                    ) : null}
                  </>
                ) : run.sealTx ? "two minutes after the breach" : "waiting"}
              </div>
            </li>
          </ol>
          {run.error && <p className="note-box">This run stopped: {run.error}</p>}
        </div>
      )}
      <div style={{ marginTop: 18 }}>
        <div className="small soft" style={{ fontWeight: 600 }}>
          Measured latency{lat?.runs ? ` over ${lat.runs} run${lat.runs === 1 ? "" : "s"}${lat.host ? ` on ${lat.host}` : ""}` : ""}
        </div>
        {lat?.seal ? (
          <table className="table small" style={{ marginTop: 6 }}>
            <thead>
              <tr>
                <th>From the breach&apos;s confirmation to</th>
                <th>Median</th>
                <th>90th pct</th>
                <th>Slowest</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["the watcher seeing it", lat.detect],
                  ["the watcher seeing it, counted from sending", lat.detectFromSend ?? null],
                  ["the notice being filed", lat.notice],
                  ["the seal confirming on devnet", lat.seal],
                ] as const
              ).map(([k, v]) =>
                v ? (
                  <tr key={k}>
                    <td>{k}</td>
                    <td className="num">{s1(v.median)}</td>
                    <td className="num">{s1(v.p90)}</td>
                    <td className="num">{s1(v.max)}</td>
                  </tr>
                ) : null,
              )}
            </tbody>
          </table>
        ) : (
          <p className="small">No run has been measured yet, so no time is shown.</p>
        )}
        {lat?.definition && <p className="tiny soft">{lat.definition}</p>}
      </div>
    </div>
  );
}
