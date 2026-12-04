"use client";
// "Verify in browser": recompute a filing's ruling hashes and the register's Merkle root with WebCrypto,
// then read the memo transaction from Solana devnet. Nothing is trusted from Sworn but the published files.
import { useState } from "react";
import { verifySeal, type VerifyReport } from "@/lib/view/verify";
import { I } from "./Icons";

export function VerifySeal({ slug, label = "Verify in browser", compact, sealId }: { slug: string; label?: string; compact?: boolean; sealId?: string | null }) {
  const [state, setState] = useState<"idle" | "run" | "done">("idle");
  const [rep, setRep] = useState<VerifyReport | null>(null);
  async function run() {
    setState("run");
    setRep(null);
    try {
      const r = await fetch(`/api/rulings/${slug}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      const j = await r.json();
      // the rulings are checked against the seal their proofs cite, read in the same request, never a separately cached latest seal
      const out = await verifySeal((j.rulings ?? []).map((x: Record<string, unknown>) => ({ claimId: String(x.claimId), ruling: x })), j.seal?.id ?? null, sealId ?? null);
      setRep(out);
    } catch {
      setRep({ ok: false, lines: [{ ok: false, text: "Could not load this filing's rulings from Sworn. Try again." }] });
    }
    setState("done");
  }
  return (
    <div className={`vf${compact ? " compact" : ""}`}>
      <div className="row1">
        <button type="button" className="btn btn-ghost btn-sm" onClick={run} disabled={state === "run"}>
          <I name="shield" />
          {state === "run" ? "Checking" : state === "done" ? "Check again" : label}
        </button>
        <span>{state === "done" && rep ? (rep.ok ? "Every check passed." : "A check did not pass; see below.") : "Hashes, root and the devnet memo, in your browser."}</span>
      </div>
      {state !== "idle" ? (
        <ul className="vf-lines" aria-live="polite">
          {state === "run" ? (
            <li className="wait">
              <I name="clock" />
              Recomputing hashes and reading the memo from Solana devnet.
            </li>
          ) : (
            rep?.lines.map((l, i) => (
              <li key={i} className={l.ok === false ? "bad" : l.ok ? "ok" : "wait"}>
                <I name={l.ok === false ? "x" : l.ok ? "check" : "clock"} />
                {l.text}
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
