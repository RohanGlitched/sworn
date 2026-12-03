"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { DemoRun } from "@/lib/core/demo";
import { explorerTx } from "@/lib/view/ui";
import { Docket } from "./Docket";

interface Stat {
  n: number;
  median: number;
  p90: number;
  max: number;
  min: number;
}
interface Status {
  worker: { at: string; ageSeconds: number | null; online: boolean; current: string | null; watcher: any; hourly?: string | null } | null;
  slot: { ok: boolean; why: string; nextAt?: string };
  pending: { id: string; at: string; status: string; runId?: string; why?: string }[];
  runs: DemoRun[];
  latency: { runs: number; host?: string | null; definition: string; detect: Stat | null; detectFromSend?: Stat | null; notice: Stat | null; seal: Stat | null; cureDetect: Stat | null } | null;
}

const s1 = (ms?: number) => (typeof ms === "number" ? `${(ms / 1000).toFixed(ms < 1000 ? 2 : 1)} s` : "…");
const t = (iso?: string) => (iso ? iso.slice(11, 19) + " UTC" : "");

export function DemoLive({ initialLatency = null }: { initialLatency?: Status["latency"] }) {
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
    // the status API is cached at the edge for 15 s, so a staged run is polled every 5 s and an idle page every 30 s
    timer.current = setTimeout(load, active ? 5000 : 30_000);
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
      if (j.queued) setMsg(`Queued. ${j.note ? j.note + " " : ""}The slip below fills in as each step happens.`);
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
  const lat = st?.latency ?? initialLatency;
  const live = active && run && !run.cureRuledAt;
  // the five steps of a run: name, done?, the measured time, and what happened
  const steps: { k: string; done: boolean; time?: string; body: ReactNode }[] = run
    ? [
        {
          k: "Breach sent",
          done: !!run.stageTx,
          time: t(run.confirmedAt),
          body: run.stageTx ? (
            <>
              5,000,000 EXHBT from the locked team wallet to the exchange wallet. <a href={explorerTx(run.stageTx, "devnet")}>The transaction</a>
            </>
          ) : (
            "Waiting for the worker to send it."
          ),
        },
        {
          k: "Watcher saw it",
          done: !!run.detectedAt,
          time: run.detectedAt ? (run.ms?.detect === 0 && typeof run.ms?.detectFromSend === "number" ? `${s1(run.ms.detectFromSend)} from sending` : `${s1(run.ms?.detect)}`) : undefined,
          body: run.detectedAt
            ? `${run.ms?.detect === 0 ? "Before the sender's own confirmation came back" : "After the transaction confirmed"}, through ${run.detectedBy === "subscription" ? "the account subscription" : "the 20-second poll"}.`
            : "Waiting.",
        },
        {
          k: "Ruled and filed",
          done: !!run.noticeId || !!run.ruledAt,
          time: run.noticeId ? s1(run.ms?.notice) : undefined,
          body: run.noticeId ? (
            <>
              W-202 ruled {run.verdict === "breached" ? "Breached" : run.verdict}. <Link href={`/notices/${run.noticeId}`}>Notice {run.noticeId}</Link> filed.
            </>
          ) : run.ruledAt ? (
            `Ruled ${run.verdict}.`
          ) : (
            "Waiting."
          ),
        },
        {
          k: "Sealed on devnet",
          done: !!run.sealTx,
          time: run.sealTx ? s1(run.ms?.seal) : undefined,
          body: run.sealTx ? (
            <>
              The ruling&apos;s hash, written in a memo. <a href={explorerTx(run.sealTx, "devnet")}>The memo</a>
            </>
          ) : (
            "Waiting."
          ),
        },
        {
          k: "Cured",
          done: !!run.cureTx,
          time: run.cureTx ? t(run.curedAt) : undefined,
          body: run.cureTx ? (
            <>
              Tokens sent back (<a href={explorerTx(run.cureTx, "devnet")}>transaction</a>){run.cureVerdict ? `. W-202 holds again, the notice is marked cured` : ""}
              {run.withdrawalSealTx ? (
                <>
                  , and <a href={explorerTx(run.withdrawalSealTx, "devnet")}>the withdrawal is sealed</a>
                </>
              ) : null}
              .
            </>
          ) : run.sealTx ? (
            "Two minutes after the breach, the tokens go back."
          ) : (
            "Waiting."
          ),
        },
      ]
    : [];
  const next = steps.findIndex((x) => !x.done);

  return (
    <div className="dl">
      <div className="dl-top">
        <div className="dl-state">
          <i className={`dl-led ${!st ? "" : online ? (live ? "on busy" : "on") : "off"}`} aria-hidden="true" />
          <div>
            <p className="dl-h">{live ? "A staged breach is running" : "Stage a breach on devnet"}</p>
            <p className="dl-sub" role="status" aria-live="polite">
              {!st
                ? "Reading the worker's status."
                : online
                  ? `Worker online, last heartbeat ${st.worker!.ageSeconds} s ago. Watcher: ${st.worker!.watcher?.mode ?? "off"}.`
                  : "The worker is not answering right now, so a staging can't start."}{" "}
              {online && st?.worker?.hourly ? `${st.worker.hourly} ` : ""}
              {st && !st.slot.ok && !live ? `${st.slot.why}${st.slot.nextAt ? ` Next free slot at ${t(st.slot.nextAt)}.` : ""}` : ""}
            </p>
          </div>
        </div>
        <button type="button" className="btn dl-go" disabled={busy || !online || !st?.slot.ok || active} onClick={stage}>
          {busy ? "Queuing" : active ? (st?.pending.length && !run?.stageTx ? "Busy: a staging is queued" : "Busy: a staged breach is running") : !st ? "Stage the breach" : !online ? "Worker not answering" : !st.slot.ok ? `Next slot at ${t(st.slot.nextAt) || "later"}` : "Stage the breach"}
        </button>
      </div>
      {msg && <p className="dl-msg">{msg}</p>}

      {run ? (
        <>
          <p className="dl-run">
            {live ? "This run" : "The latest run"}, {run.id}, {run.sentAt ? `sent ${t(run.sentAt)} on ${run.sentAt.slice(0, 10)}` : "queued"}
            {run.host ? " from the worker" : ""}.
          </p>
          <div className="slip paper dl-slip" role="list" aria-label="Routing slip for this run">
            <p className="slip-head">
              <b>Run {run.id}</b>
              <span className="small">Each box is initialled with its time when the step is done.</span>
            </p>
            <div className="slip-boxes">
              {steps.map((x, i) => {
                const now = !x.done && i === next && live;
                return (
                  <div key={x.k} role="listitem" className={`slip-box${x.done ? " is-done" : now ? " is-now" : " is-wait"}`}>
                    <p className="slip-to">
                      <span className="slip-n">{i + 1}</span> {x.k}
                    </p>
                    <p className="slip-does small">{x.body}</p>
                    <p className={`slip-init${x.done ? "" : " is-empty"} small`}>
                      {x.done ? (
                        <>
                          <span className="slip-mark" aria-hidden="true">
                            ✓
                          </span>
                          {x.time || "Done"}
                        </>
                      ) : now ? (
                        "Happening now"
                      ) : (
                        "Not yet"
                      )}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
          {run.error && <p className="dl-msg">This run stopped: {run.error}</p>}
        </>
      ) : st ? (
        <p className="dl-run">No run yet. The first press starts one.</p>
      ) : null}

      <div className="dl-lat">
        <p className="dl-lh">Measured{lat?.runs ? ` over ${lat.runs} run${lat.runs === 1 ? "" : "s"}${lat.host ? " on the worker" : ""}` : ""}, from the breach&apos;s confirmation</p>
        {lat?.seal ? (
          <>
            <Docket
              className="dl-docket"
              head="The median of each step"
              items={(
                [
                  ["Watcher sees it", lat.detect],
                  ["Notice filed", lat.notice],
                  ["Seal confirmed", lat.seal],
                ] as const
              )
                .filter(([, v]) => v)
                .map(([k, v]) => ({ n: s1(v!.median), label: `${k}. 90% within ${s1(v!.p90)}; slowest ${s1(v!.max)}.` }))}
            />
            {lat.definition && (
              <details className="dl-def">
                <summary>How these are measured</summary>
                <p>{lat.definition}</p>
              </details>
            )}
          </>
        ) : (
          <p className="dl-sub">No run has been measured yet, so no time is shown.</p>
        )}
      </div>
    </div>
  );
}
