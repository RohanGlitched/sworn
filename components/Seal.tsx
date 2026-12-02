"use client";
import { useState } from "react";
import { fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import { explorerTx, short } from "@/lib/view/ui";
import { verifySeal, type VerifyReport } from "@/lib/view/verify";
import { BlindSeal } from "./home/Chapter";

export interface SealLite {
  id: string;
  root: string;
  count: number;
  tx?: string;
  slot?: number;
  signer?: string;
  at: string;
  cluster: string;
  memo: string;
}

/** The blind seal: an uninked relief pressed into the sheet. */
export function SealMark({ embossing, id = "", count = 0, cluster = "devnet" }: { embossing?: boolean; id?: string; count?: number; cluster?: string }) {
  return (
    <div className={`seal${embossing ? " embossing" : ""}`}>
      <BlindSeal id={id || "pending"} count={count} cluster={cluster} />
    </div>
  );
}

export function SealBlock({ seal, embossing, rulingHashes, label }: { seal: SealLite | null; embossing?: boolean; rulingHashes?: { claimId: string; ruling: Record<string, unknown> }[]; label?: string }) {
  const [rep, setRep] = useState<VerifyReport | null>(null);
  const [busy, setBusy] = useState(false);
  if (!seal || !seal.tx) {
    return (
      <div className="seal-wrap">
        <div className="seal-text soft">Not sealed yet. The notary seals the register on Solana devnet once an hour when a ruling changes.</div>
        <SealMark />
      </div>
    );
  }
  return (
    <div className="seal-wrap">
      <div className="seal-text">
        <div style={{ fontWeight: 600 }}>{label ?? `Sealed on Solana ${seal.cluster}, ${fmtDateTimeUtc(seal.at)}`}</div>
        <div className="soft">
          {fmtInt(seal.count)} rulings under one Merkle root, memo tx <a href={explorerTx(seal.tx, seal.cluster)}>{short(seal.tx, 6)}</a>
        </div>
        <div className="actions" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                setRep(await verifySeal(rulingHashes ?? []));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Verifying…" : "Verify in your browser"}
          </button>
        </div>
        {rep && (
          <ul className="tiny" role="status" style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            {rep.lines.map((l, i) => (
              <li key={i} className={l.ok === false ? "bad" : l.ok ? "ok" : undefined}>
                {l.text}
              </li>
            ))}
          </ul>
        )}
      </div>
      <SealMark embossing={embossing} id={seal.id} count={seal.count} cluster={seal.cluster} />
    </div>
  );
}
