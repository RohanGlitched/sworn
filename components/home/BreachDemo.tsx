"use client";
// The live demonstration: stage a breach of the demo token's lock on devnet and watch each step land.
// Reads /api/demo/status (CDN-cached for 15 s) and posts to /api/demo/stage.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { DemoRun } from "@/lib/core/demo";
import { explorerTx } from "@/lib/view/ui";
import { I, type IconName } from "@/components/ui/Icons";
import { DemoStage } from "./DemoStage";
import { MYRUN_EVENT, type MyRun } from "./MyRunRow";

interface Status {
  worker: { at: string; ageSeconds: number | null; online: boolean; current: string | null; watcher: { mode?: string } | null; hourly?: string | null } | null;
  slot: { ok: boolean; why: string; nextAt?: string };
  pending: { id: string; at: string; status: string; runId?: string; why?: string }[];
  runs: DemoRun[];
}

const s1 = (ms?: number) => (typeof ms === "number" ? `${(ms / 1000).toFixed(ms < 1000 ? 2 : 1)} s` : "");
const t = (iso?: string) => (iso ? iso.slice(11, 19) : "");
function agoLong(iso: string, now: number) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 90) return "a minute ago";
  const m = Math.round(s / 60);
  if (m < 90) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} hours ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function BreachDemo({ initial, amount, medianMs }: { initial: DemoRun[]; amount: string; medianMs?: number }) {
  const [st, setSt] = useState<Status | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // the request this visitor just made: while it is set the panel shows only that run
  const [mine, setMine] = useState<{ id: string; at: number } | null>(null);
  const [myRun, setMyRun] = useState<DemoRun | null>(null);
  const [myState, setMyState] = useState<string>("queued");
  const [tick, setTick] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const h = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(h);
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/demo/status?x=${Date.now()}`, { cache: "no-store" });
      if (r.ok) setSt(await r.json());
    } catch {}
  }, []);
  const poll = useCallback(async (id: string) => {
    try {
      const r = await fetch(`/api/demo/status?run=${encodeURIComponent(id)}&x=${Date.now()}`, { cache: "no-store" });
      if (!r.ok) return;
      const j = await r.json();
      setSt(j);
      if (j.request) setMyState(j.request.status);
      if (j.run) setMyRun(j.run);
    } catch {}
  }, []);
  const runs = st?.runs ?? initial;
  const run: DemoRun | null = mine ? myRun : (runs[0] ?? null);
  const mineDone = !!mine && (!!myRun?.cureRuledAt || !!myRun?.error || myState === "refused" || (myState === "done" && !!myRun));
  const active = mine
    ? !mineDone
    : !!st && (st.pending.length > 0 || (!!run && !run.cureRuledAt && !run.error && Date.now() - Date.parse(run.sentAt ?? run.requestedAt ?? "0") < 15 * 60_000));

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (mine && !mineDone) {
      timer.current = setTimeout(() => {
        poll(mine.id);
        setTick((n) => n + 1);
      }, 1000);
    } else {
      timer.current = setTimeout(load, active ? 5000 : 45_000);
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [st, tick, active, mine, mineDone, load, poll]);
  // when a run finishes, read the plain status once for the next free slot
  useEffect(() => {
    if (mineDone) load();
  }, [mineDone, load]);
  // a slot opens at a clock time: re-render then, so the button does not wait for the next poll
  const nextAtMs = st?.slot.nextAt ? Date.parse(st.slot.nextAt) : null;
  useEffect(() => {
    if (!nextAtMs || nextAtMs <= Date.now()) return;
    const h = setTimeout(() => setTick((n) => n + 1), Math.min(nextAtMs - Date.now() + 200, 2_000_000));
    return () => clearTimeout(h);
  }, [nextAtMs]);
  const slotOk = !!st && (st.slot.ok || (nextAtMs !== null && nextAtMs <= Date.now()));

  async function stage() {
    setBusy(true);
    setMsg(null);
    // clear the previous run at once: the panel is about this press only
    setMyRun(null);
    setMyState("queued");
    try {
      const r = await fetch("/api/demo/stage", { method: "POST", cache: "no-store" });
      const j = await r.json();
      if (j.queued && j.request?.id) {
        setMine({ id: j.request.id, at: Date.now() });
        setMsg(`Sent as ${j.request.id}. ${j.note ? j.note + " " : ""}Each step fills in as it happens.`);
        poll(j.request.id);
        // on a phone the steps sit below the button: bring them into view
        if (window.matchMedia("(max-width: 720px)").matches) setTimeout(() => stageRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }), 80);
      } else {
        setMine(null);
        setMsg(j.error ?? j.why ?? "Not queued.");
        await load();
      }
    } catch {
      setMine(null);
      setMsg("The request did not reach the server. Check your connection and press again.");
    } finally {
      setBusy(false);
    }
  }
  const elapsed = mine && !mineDone ? Math.max(0, (Date.now() - mine.at) / 1000) : null;
  const mySeal = mine && run?.ms?.seal ? run.ms.seal : null;
  // tell the timings card, which sits outside this component
  useEffect(() => {
    const d: MyRun = mine ? (mySeal ? { state: "done", seal: mySeal } : { state: "running", elapsed: elapsed ?? 0 }) : { state: "idle" };
    window.dispatchEvent(new CustomEvent(MYRUN_EVENT, { detail: d }));
  }, [mine, mySeal, elapsed]);

  const online = st?.worker?.online;
  const shown: DemoRun | null = run ?? (mine ? ({ id: mine.id, trigger: "public" } as DemoRun) : null);
  const live = active && !!shown && !shown.cureRuledAt;
  const steps: { k: string; ic: IconName; c: string; done: boolean; later?: boolean; time?: string; body: ReactNode }[] = shown
    ? [
        {
          k: "Lock broken",
          ic: "lock",
          c: "var(--v-breached)",
          done: !!shown.stageTx,
          time: t(shown.confirmedAt),
          body: shown.stageTx ? (
            <>
              {amount} EXHBT leave the locked team wallet. <a href={explorerTx(shown.stageTx, "devnet")}>Transaction</a>
            </>
          ) : (
            "The worker sends the transfer from Sworn's own devnet wallet."
          ),
        },
        {
          k: "Watcher sees it",
          ic: "eye",
          c: "var(--tx-2)",
          done: !!shown.detectedAt,
          time: shown.detectedAt ? `+${s1(shown.ms?.detect === 0 ? shown.ms?.detectFromSend : shown.ms?.detect)}` : undefined,
          body: shown.detectedAt ? `Through ${shown.detectedBy === "subscription" ? "the account subscription" : "the 20-second poll"}${shown.ms?.detect === 0 ? ", before the sender's own confirmation came back" : ""}.` : "Account subscription, with a 20-second poll behind it.",
        },
        {
          k: "Ruled Breached, notice filed",
          ic: "gavel",
          c: "var(--v-breached)",
          done: !!shown.noticeId,
          time: shown.noticeId ? `+${s1(shown.ms?.notice)}` : undefined,
          body: shown.noticeId ? (
            <>
              W-202 ruled the lock broken. <Link href={`/notices/${shown.noticeId}`}>Notice {shown.noticeId}</Link>
            </>
          ) : (
            "W-202 re-rules the lock claim."
          ),
        },
        {
          k: "Sealed on Solana devnet",
          ic: "seal",
          c: "var(--accent-tx)",
          done: !!shown.sealTx,
          time: shown.sealTx ? `+${s1(shown.ms?.seal)}` : undefined,
          body: shown.sealTx ? (
            <>
              The notice&apos;s hash in a memo. <a href={explorerTx(shown.sealTx, "devnet")}>Memo</a>
            </>
          ) : (
            "The notice's hash goes into a devnet memo."
          ),
        },
        {
          k: "Cured",
          ic: "check",
          c: "var(--v-holds)",
          // the cure is sent about two minutes after the breach: until its transaction lands this step is pending, not "Now"
          later: true,
          done: !!shown.cureTx,
          time: shown.cureTx ? t(shown.curedAt) : undefined,
          body: shown.cureTx ? (
            <>
              Tokens sent back{shown.cureVerdict ? ", the lock holds again and the notice is marked cured" : ""}. <a href={explorerTx(shown.cureTx, "devnet")}>Transaction</a>
            </>
          ) : (
            "Two minutes later the tokens go back."
          ),
        },
      ]
    : [];
  const next = steps.findIndex((x) => !x.done);
  const label = busy
    ? "Sending"
    : active
      ? mine
        ? "Running, back in about 2 min"
        : "A run is in progress"
      : !st
        ? "Stage the breach"
        : !online
          ? "Worker not answering"
          : !slotOk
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
            {st && !slotOk && !live ? st.slot.why : st?.worker?.hourly && online ? st.worker.hourly : `${amount} EXHBT out of a wallet the demo filing locks until 2027. Sworn's keys, not yours.`}
          </span>
        </div>
        <button type="button" className="btn btn-primary" disabled={busy || !online || !slotOk || active} onClick={stage}>
          <I name="play" />
          {label}
        </button>
      </div>
      {mine && (elapsed !== null || mySeal) ? (
        <p className="bd-msg bd-yours" role="status">
          {mySeal ? (
            <>
              <b>Your run: {(mySeal / 1000).toFixed(1)} s</b> from the transfer to a sealed notice{medianMs ? <>, against a median of {(medianMs / 1000).toFixed(1)} s</> : null}.
            </>
          ) : (
            <>Your run: {elapsed!.toFixed(0)} s since you pressed{medianMs ? <>, median to a sealed notice {(medianMs / 1000).toFixed(1)} s</> : null}.</>
          )}
        </p>
      ) : null}
      {msg ? (
        <p className="bd-msg" role="status">
          {msg}
        </p>
      ) : null}
      <div ref={stageRef} className="bd-stagewrap">
      {shown ? (
        <>
          <DemoStage opened={!!shown.stageTx} breached={!!shown.noticeId} cured={!!shown.cureVerdict} seal={shown.sealTx ?? null} idle={!live && !mine} />
          {!live && !mine ? (
            <p className="bd-last">
              Last run {shown.sentAt ? (now ? agoLong(shown.sentAt, now) : shown.sentAt.slice(0, 10)) : "(date not recorded)"}, {shown.id}. Press the button for a fresh one.
            </p>
          ) : null}
        </>
      ) : null}
      {shown ? (
        <ol className={`bd-steps${!live && !mine ? " stale" : ""}`} aria-label={`${live ? "This run" : "The latest run"}, ${shown.id}`}>
          {steps.map((x, i) => {
            const now = !x.done && i === next && live && !x.later;
            return (
              <li key={x.k} className={`bd-step ${x.done ? "done" : now ? "now" : "wait"}`} style={{ "--c": x.c } as CSSProperties}>
                <span className="ic" aria-hidden="true">
                  <I name={x.ic} />
                </span>
                <span>
                  <span className="k">{x.k}</span>
                  <span className="b">{x.body}</span>
                </span>
                <span className="tm">{x.done ? x.time || "Done" : now ? "Now" : x.later && live ? "Pending" : "Waiting"}</span>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="empty">
          <b>No run yet</b>The first press starts one.
        </div>
      )}
      </div>
      {runs.length > 1 ? (
        <div className="bd-foot">
          <div className="eh">
            <span>Earlier runs</span>
            <span>{Math.min(4, runs.length - 1)} of {runs.length - 1}</span>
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
