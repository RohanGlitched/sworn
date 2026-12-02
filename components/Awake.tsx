"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ago } from "@/lib/view/ui";

export interface AwakeInfo {
  at: string | null;
  host?: string | null;
  current?: string | null;
  lastHourly?: string | null;
  nextHourly?: string | null;
  nextDaily?: string | null;
}

const hhmm = (iso?: string | null) => (iso ? iso.slice(11, 16) + " UTC" : "");

/** "Agent awake": the worker's heartbeat, read again every 30 seconds. Quiet after 3 minutes without a report. */
export function Awake({ initial, variant = "line" }: { initial: AwakeInfo | null; variant?: "line" | "chip" }) {
  const [hb, setHb] = useState<AwakeInfo | null>(initial);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/heartbeat", { cache: "no-store" });
        if (r.ok && alive) setHb(await r.json());
      } catch {}
      if (alive) setNow(Date.now());
    };
    setNow(Date.now());
    load();
    const id = setInterval(load, 30_000);
    const tick = setInterval(() => setNow(Date.now()), 5_000);
    return () => {
      alive = false;
      clearInterval(id);
      clearInterval(tick);
    };
  }, []);

  const age = hb?.at && now ? (now - Date.parse(hb.at)) / 1000 : null;
  const state = !hb?.at ? "none" : age !== null && age > 180 ? "quiet" : "awake";
  const busy = state === "awake" && hb?.current;
  const head = state === "none" ? "Agent status not reported" : state === "quiet" ? "Agent quiet" : busy ? "Agent awake and working" : "Agent awake";
  const when = hb?.at ? (now ? ago(hb.at, now) : `at ${hhmm(hb.at)}`) : "";

  if (variant === "chip")
    return (
      <Link href="/agent" className={`awake chip-awake s-${state}`} title={hb?.at ? `Last report ${when}${hb.host ? ` from ${hb.host}` : ""}` : undefined}>
        <i className="awake-led" aria-hidden="true" />
        <span>{head}</span>
      </Link>
    );

  return (
    <p className={`awake s-${state}`} role="status">
      <i className="awake-led" aria-hidden="true" />
      <span>
        <b>{head}.</b>{" "}
        {state === "none"
          ? "The worker has not written a heartbeat yet."
          : `${busy ? `Working on ${hb!.current}. ` : ""}Last report ${when}${hb?.host ? ` from ${hb.host}` : ""}.${hb?.nextHourly ? ` Next hourly run at ${hhmm(hb.nextHourly)}.` : ""}`}
      </span>
    </p>
  );
}
