"use client";
// The live demonstration: stage a breach of the demo token's lock on devnet and watch each step land.
// Reads /api/demo/status (CDN-cached for 15 s) and posts to /api/demo/stage.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { DemoRun } from "@/lib/core/demo";
import { explorerTx } from "@/lib/view/ui";
import { I, type IconName } from "@/components/ui/Icons";

interface Status {
  worker: { at: string; ageSeconds: number | null; online: boolean; current: string | null; watcher: { mode?: string } | null; hourly?: string | null } | null;
  slot: { ok: boolean; why: string; nextAt?: string };
  pending: { id: string; at: string; status: string; runId?: string; why?: string }[];
  runs: DemoRun[];
}

const s1 = (ms?: number) => (typeof ms === "number" ? `${(ms / 1000).toFixed(ms < 1000 ? 2 : 1)} s` : "");
const t = (iso?: string) => (iso ? iso.slice(11, 19) : "");

export function BreachDemo({ initial, amount }: { initial: DemoRun[]; amount: string }) {
  const [st, setSt] = useState<Status | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/demo/status");
      if (r.ok) setSt(await r.json());
    } catch {}
  }, []);
  const runs = st?.runs ?? initial;
  const run = runs[0] ?? null;
  const active = !!st && (st.pending.length > 0 || (!!run && !run.cureRuledAt && !run.error && Date.now() - Date.parse(run.sentAt ?? run.requestedAt ?? "0") < 15 * 60_000));

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(load, active ? 3000 : 45_000);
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
      if (j.queued) setMsg(`Queued as ${j.request?.id ?? "a new request"}. ${j.note ? j.note + " " : ""}Each step below fills in as it happens.`);
      else setMsg(j.error ?? j.why ?? "Not queued.");
      await load();
    } catch {
      setMsg("The request did not reach the server. Check your connection and press again.");
    } finally {
      setBusy(false);
    }
  }

  const online = st?.worker?.online;
  const live = active && run && !run.cureRuledAt;
  const steps: { k: string; ic: IconName; c: string; done: boolean; time?: string; body: ReactNode }[] = run
    ? [
        {
          k: "Lock broken",
          ic: "lock",
          c: "var(--v-breached)",
          done: !!run.stageTx,
          time: t(run.confirmedAt),
          body: run.stageTx ? (
            <>
              {amount} EXHBT leave the locked team wallet. <a href={explorerTx(run.stageTx, "devnet")}>Transaction</a>
            </>
          ) : (
            "The worker sends the transfer from Sworn's own devnet wallet."
          ),
        },
        {
          k: "Watcher sees it",
          ic: "eye",
          c: "var(--tx-2)",
          done: !!run.detectedAt,
          time: run.detectedAt ? `+${s1(run.ms?.detect === 0 ? run.ms?.detectFromSend : run.ms?.detect)}` : undefined,
          body: run.detectedAt ? `Through ${run.detectedBy === "subscription" ? "the account subscription" : "the 20-second poll"}${run.ms?.detect === 0 ? ", before the sender's own confirmation came back" : ""}.` : "Account subscription, with a 20-second poll behind it.",
        },
        {
          k: "Ruled Breached, notice filed",
          ic: "gavel",
          c: "var(--v-breached)",
          done: !!run.noticeId,
          time: run.noticeId ? `+${s1(run.ms?.notice)}` : undefined,
          body: run.noticeId ? (
            <>
              W-202 ruled the lock broken. <Link href={`/notices/${run.noticeId}`}>Notice {run.noticeId}</Link>
            </>
          ) : (
            "W-202 re-rules the lock claim."
          ),
        },
        {
          k: "Sealed on Solana devnet",
          ic: "seal",
          c: "var(--accent-tx)",
          done: !!run.sealTx,
          time: run.sealTx ? `+${s1(run.ms?.seal)}` : undefined,
          body: run.sealTx ? (
            <>
              The notice&apos;s hash in a memo. <a href={explorerTx(run.sealTx, "devnet")}>Memo</a>
            </>
          ) : (
            "The notice's hash goes into a devnet memo."
          ),
        },
        {
          k: "Cured",
          ic: "check",
          c: "var(--v-holds)",
          done: !!run.cureTx,
          time: run.cureTx ? t(run.curedAt) : undefined,
          body: run.cureTx ? (
            <>
              Tokens sent back{run.cureVerdict ? ", the lock holds again and the notice is marked cured" : ""}. <a href={explorerTx(run.cureTx, "devnet")}>Transaction</a>
            </>
          ) : (
            "Two minutes later the tokens go back."
          ),
        },
      ]
    : [];
  const next = steps.findIndex((x) => !x.done);
  const label = busy
    ? "Queuing"
    : active
      ? "A staging is running"
      : !st
        ? "Stage the breach"
        : !online
          ? "Worker not answering"
          : !st.slot.ok
            ? `Next slot at ${st.slot.nextAt ? st.slot.nextAt.slice(11, 16) + " UTC" : "later"}`
            : "Stage the breach";

  return (
    <div className="panel bd">
      <div className="panel-bar">
        <i className={`dot-live${st && !online ? " dot-off" : ""}`} aria-hidden="true" />
        <strong>EXHBT lock</strong>
        <span className="muted">Solana devnet</span>
        <span className="r" aria-live="polite">
          {!st ? "Reading the worker" : online ? `Worker online, heartbeat ${st.worker!.ageSeconds ?? 0} s ago` : "Worker not answering"}
        </span>
      </div>
      <div className="bd-top">
        <div className="who">
          <b>{live ? "A staged breach is running" : "Break the demonstration lock"}</b>
          <span>
            {st && !st.slot.ok && !live ? st.slot.why : st?.worker?.hourly && online ? st.worker.hourly : `${amount} EXHBT out of a wallet the demo filing locks until 2027. Sworn's keys, not yours.`}
          </span>
        </div>
        <button type="button" className="btn btn-primary" disabled={busy || !online || !st?.slot.ok || active} onClick={stage}>
          <I name="play" />
          {label}
        </button>
      </div>
      {msg ? (
        <p className="bd-msg" role="status">
          {msg}
        </p>
      ) : null}
      {run ? (
        <ol className="bd-steps" aria-label={`${live ? "This run" : "The latest run"}, ${run.id}`}>
          {steps.map((x, i) => {
            const now = !x.done && i === next && live;
            return (
              <li key={x.k} className={`bd-step ${x.done ? "done" : now ? "now" : "wait"}`} style={{ "--c": x.c } as CSSProperties}>
                <span className="ic" aria-hidden="true">
                  <I name={x.ic} />
                </span>
                <span>
                  <span className="k">{x.k}</span>
                  <span className="b">{x.body}</span>
                </span>
                <span className="tm">{x.done ? x.time || "Done" : now ? "Now" : "Waiting"}</span>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="empty">
          <b>No run yet</b>The first press starts one.
        </div>
      )}
      {runs.length > 1 ? (
        <div className="bd-foot">
          <div className="eh">
            <span>Earlier runs</span>
            <span>{runs.length} shown</span>
          </div>
          <ul className="bd-runs">
            {runs.slice(1, 5).map((r) => (
              <li key={r.id}>
                <i className="d" style={{ "--c": r.cureRuledAt ? "var(--v-holds)" : r.error ? "var(--v-cant)" : "var(--v-changed)" } as CSSProperties} aria-hidden="true" />
                <span className="mono">{r.id.replace(/^D-/, "")}</span>
                <span>
                  {r.noticeId ? <Link href={`/notices/${r.noticeId}`}>{r.noticeId}</Link> : "No notice"}
                  {r.ms?.seal ? `, sealed in ${s1(r.ms.seal)}` : r.error ? ", stopped" : ""}
                  {r.cureRuledAt ? ", cured" : ""}
                </span>
                <span className="t">{r.sentAt ? r.sentAt.slice(0, 10) : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
