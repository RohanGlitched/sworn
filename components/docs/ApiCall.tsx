"use client";
import { useState } from "react";

/** One API call: the curl line to copy, and for read-only routes a button that runs it from your browser. */
export function ApiCall({ curl, path, tryable }: { curl: string; path: string; tryable?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ status: number; ms: number; body: string; more: number } | null>(null);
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
      setOut({ status: r.status, ms: Math.round(performance.now() - t0), body: lines.slice(0, 40).join("\n"), more: Math.max(0, lines.length - 40) });
    } catch {
      setErr("The request did not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="api-call">
      <pre className="code">
        <span className="c-cmd">{curl}</span>
      </pre>
      <div className="actions api-act">
        <button
          type="button"
          className="btn btn-sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(curl);
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            } catch {}
          }}
        >
          {copied ? "Copied" : "Copy the command"}
        </button>
        {tryable && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={run}>
            {busy ? "Calling…" : out ? "Call it again" : "Call it from your browser"}
          </button>
        )}
      </div>
      {err && (
        <p className="small" role="alert">
          {err}
        </p>
      )}
      {out && (
        <div className="api-out" role="status">
          <p className="tiny soft">
            HTTP {out.status} in {out.ms} ms{out.more ? `. First 40 lines shown; ${out.more} more in the full response.` : "."}
          </p>
          <pre className="code">{out.body}</pre>
        </div>
      )}
    </div>
  );
}
