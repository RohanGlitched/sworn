"use client";
import { useState } from "react";
import { Copy } from "@/components/ui/Copy";
import { I } from "@/components/ui/Icons";

const LINES = 40;

/** One API call: the curl line to copy and, for read-only routes, "Try it", which runs the same cached GET from your browser. */
export function ApiCall({ curl, path, tryable }: { curl: string; path: string; tryable?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ status: number; ms: number; cache: string | null; body: string; more: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setErr(null);
    const t0 = performance.now();
    try {
      const r = await fetch(path, { headers: { accept: "application/json" } });
      const text = await r.text();
      let pretty = text;
      try {
        pretty = JSON.stringify(JSON.parse(text), null, 2);
      } catch {}
      const lines = pretty.split("\n");
      setOut({ status: r.status, ms: Math.round(performance.now() - t0), cache: r.headers.get("x-vercel-cache"), body: lines.slice(0, LINES).join("\n"), more: Math.max(0, lines.length - LINES) });
    } catch {
      setErr("The request did not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dx-call">
      <div className="code">
        <div className="code-bar">
          <span>curl</span>
          <span className="r">
            <Copy text={curl} label="Copy" />
            {tryable ? (
              <button type="button" className="btn-xs dx-try" disabled={busy} onClick={run}>
                <I name="play" />
                {busy ? "Calling" : out ? "Run again" : "Try it"}
              </button>
            ) : null}
          </span>
        </div>
        <pre>
          <span className="c-p">$ </span>
          <span className="c-k">{curl}</span>
        </pre>
      </div>
      {err ? (
        <p className="dx-err" role="alert">
          {err}
        </p>
      ) : null}
      {out ? (
        <div className="code dx-out" role="status">
          <div className="code-bar">
            <span className={`dx-st${out.status < 300 ? " ok" : " bad"}`}>
              <i aria-hidden="true" />
              HTTP {out.status}
            </span>
            <span>{out.ms} ms</span>
            {out.cache ? <span>Edge cache {out.cache}</span> : null}
            <span className="r">
              <button type="button" className="btn-xs" onClick={() => setOut(null)} aria-label="Close the response">
                <I name="x" />
                Close
              </button>
            </span>
          </div>
          <pre>{out.body}</pre>
          {out.more ? (
            <p className="dx-more">
              First {LINES} lines shown; {out.more} more in the full response. <a href={path}>Open the full JSON</a>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
