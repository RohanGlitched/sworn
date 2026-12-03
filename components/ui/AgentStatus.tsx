"use client";
// The agent's heartbeat, read from /api/heartbeat (answered by the CDN, at most once per 15 s).
import Link from "next/link";
import { useEffect, useState } from "react";

interface Beat {
  online: boolean;
  ageSeconds: number | null;
  current: string | null;
}

export function useHeartbeat(every = 60_000) {
  const [hb, setHb] = useState<Beat | null | undefined>(undefined);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/heartbeat");
        const j = r.ok ? await r.json() : null;
        if (alive) setHb(j && typeof j.online === "boolean" ? j : null);
      } catch {
        if (alive) setHb(null);
      }
      if (alive && document.visibilityState !== "hidden") t = setTimeout(load, every);
    };
    load();
    const vis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", vis);
    return () => {
      alive = false;
      clearTimeout(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [every]);
  return hb;
}

export function AgentStatus() {
  const hb = useHeartbeat();
  const text = hb === undefined ? "Reading the agent's heartbeat" : !hb ? "Agent status not reported" : hb.online ? `Agent online, heartbeat ${hb.ageSeconds ?? 0} s ago` : `Agent quiet for ${Math.round((hb.ageSeconds ?? 0) / 60)} min`;
  return (
    <Link href="/agent" className="foot-status" aria-live="polite">
      <i className={`dot-live${hb && hb.online ? "" : " dot-off"}`} aria-hidden="true" />
      {text}
    </Link>
  );
}
