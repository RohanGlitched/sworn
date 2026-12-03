"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ago } from "@/lib/view/ui";
import { hhmm, hourlyLine, type AwakeInfo } from "@/lib/view/hourly";
export { hourlyLine, type AwakeInfo };

/** "Agent awake": the worker's heartbeat (a CDN-cached API), read again every 60 seconds. Quiet after 3 minutes without a report. */
export function Awake({ initial, variant = "line" }: { initial: AwakeInfo | null; variant?: "line" | "chip" }) {
  const [hb, setHb] = useState<AwakeInfo | null>(initial);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/heartbeat");
        if (r.ok && alive) setHb(await r.json());
      } catch {}
      if (alive) setNow(Date.now());
    };
    setNow(Date.now());
    load();
    const id = setInterval(load, 60_000);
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
      <Link href="/agent" className={`awake chip-awake s-${state}`} title={hb?.at ? `Last report ${when} from the worker` : undefined}>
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
          : `${busy ? `Working on ${hb!.current}. ` : ""}Last report ${when} from the worker. ${hourlyLine(hb)}`}
      </span>
    </p>
  );
}
