"use client";
// The worker's heartbeat as a console panel. Reads the CDN-cached /api/heartbeat every 60 s while the tab is visible.
import { useEffect, useState } from "react";
import { ago } from "@/lib/view/ui";
import { hhmm, hourlyLine, type AwakeInfo } from "@/lib/view/hourly";

type Beat = AwakeInfo & { mainnetWatcher?: { accounts?: number; pollS?: number; lastPollAt?: string; lastChangeAt?: string } | null; watcher?: { mode?: string; lastPollAt?: string } | null; lastDaily?: { at?: string; added?: string[] } | null };

export function Beat({ initial, names, blocked, mainnet }: { initial: Beat | null; names: Record<string, string>; blocked?: boolean; mainnet?: { alive?: boolean; downSince?: string | null; accounts?: number; pollS?: number; lastPollAt?: string } | null }) {
  const [hb, setHb] = useState<Beat | null>(initial);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    let t: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const r = await fetch("/api/heartbeat");
        if (r.ok && alive) setHb(await r.json());
      } catch {}
      if (!alive) return;
      setNow(Date.now());
      if (document.visibilityState !== "hidden") t = setTimeout(load, 60_000);
    };
    setNow(Date.now());
    load();
    const tick = setInterval(() => setNow(Date.now()), 5_000);
    const vis = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(t);
        load();
      }
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      alive = false;
      clearTimeout(t);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  const age = hb?.at && now ? (now - Date.parse(hb.at)) / 1000 : null;
  const state: "none" | "quiet" | "awake" = !hb?.at ? "none" : age !== null && age > 180 ? "quiet" : "awake";
  const busy = state === "awake" && hb?.current ? hb.current : null;
  const head = state === "none" ? "No heartbeat yet" : state === "quiet" ? "Agent quiet" : busy ? "Working" : "Online, idle";
  const when = hb?.at ? (now ? ago(hb.at, now) : `at ${hhmm(hb.at)}`) : "";
  const mw = mainnet ?? hb?.mainnetWatcher ?? null;
  const mwAge = mw?.lastPollAt && now ? (now - Date.parse(mw.lastPollAt)) / 1000 : null;
  const subject = busy ? (busy === "demo" ? "a staged demonstration" : (names[busy] ?? busy)) : null;

  return (
    <div className="panel ag-beat" aria-labelledby="beat-h">
      <div className="panel-bar">
        <i className={`dot-live${state === "awake" ? "" : " dot-off"}`} aria-hidden="true" />
        <strong id="beat-h">Worker</strong>
        <span className="muted">heartbeat</span>
        <span className="r" aria-live="polite">
          {hb?.at ? `Last report ${when}` : "Not reported"}
        </span>
      </div>
      <div className="ag-beat-body">
        <p className={`ag-state s-${state}`} role="status">
          {head}
          {subject ? <span>on {subject}</span> : null}
        </p>
        <p className="ag-beat-line">{state === "none" ? "The worker has not written a heartbeat yet." : hourlyLine(hb)}</p>
        <dl className="kv ag-kv">
          <dt>Next hourly</dt>
          <dd>{hb?.nextHourly ? hhmm(hb.nextHourly) : "Not scheduled"}</dd>
          <dt>Next sweep</dt>
          <dd>{hb?.nextDaily ? `${hb.nextDaily.slice(0, 10)}, ${hhmm(hb.nextDaily)}` : "Not scheduled"}</dd>
          <dt>Watcher</dt>
          <dd>{hb?.watcher?.mode ?? "Not reported"}</dd>
          <dt>Mainnet watcher</dt>
          <dd>{mw && (mw as { alive?: boolean }).alive === false ? `Down${(mw as { downSince?: string | null }).downSince ? ` since ${hhmm((mw as { downSince?: string | null }).downSince)}` : ""}` : mw ? (mwAge !== null && mwAge > 900 ? `Quiet, last poll ${ago(mw.lastPollAt!, now ?? Date.now())}` : `Polling ${mw.accounts ?? "?"} accounts every ${mw.pollS ?? "?"} s${mw.lastPollAt && now ? `, last poll ${ago(mw.lastPollAt, now)}` : ""}`) : "Not reported"}</dd>
          <dt>Last sweep</dt>
          <dd>{hb?.lastDaily?.at ? `${hhmm(hb.lastDaily.at)}, ${blocked ? "blocked, nothing read" : hb.lastDaily.added?.length ? `${hb.lastDaily.added.length} new filing${hb.lastDaily.added.length === 1 ? "" : "s"}` : "no new filings"}` : "None yet"}</dd>
        </dl>
      </div>
    </div>
  );
}
