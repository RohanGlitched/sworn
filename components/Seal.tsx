"use client";
import { useState } from "react";
import { fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import { explorerTx, short } from "@/lib/view/ui";
import { verifySeal, type VerifyReport } from "@/lib/view/verify";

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
export function SealMark({ embossing }: { embossing?: boolean }) {
  const pts: string[] = [];
  const n = 36;
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n;
    const r = i % 2 ? 58 : 63;
    pts.push(`${(66 + r * Math.cos(a)).toFixed(2)},${(66 + r * Math.sin(a)).toFixed(2)}`);
  }
  const rim = pts.join(" ");
  return (
    <svg className={`seal${embossing ? " embossing" : ""}`} viewBox="0 0 132 132" role="img" aria-label="Blind seal of the register">
      <defs>
        <path id="sealRing" d="M66,66 m-42,0 a42,42 0 1,1 84,0 a42,42 0 1,1 -84,0" />
        <clipPath id="sealClip">
          <polygon points={rim} />
        </clipPath>
        <linearGradient id="sealSweep" x1="0" x2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g fill="none" strokeWidth="1.4">
        <polygon className="relief-hi" points={rim} transform="translate(-0.8,-0.8)" />
        <polygon className="relief-lo" points={rim} transform="translate(0.8,0.8)" />
        <circle className="relief-hi" cx="65.2" cy="65.2" r="50" />
        <circle className="relief-lo" cx="66.8" cy="66.8" r="50" />
        <circle className="relief-hi" cx="65.2" cy="65.2" r="30" />
        <circle className="relief-lo" cx="66.8" cy="66.8" r="30" />
        <path className="relief-hi" d="M53 65.5l8 8 16-17" transform="translate(-0.8,-0.8)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path className="relief-lo" d="M53 65.5l8 8 16-17" transform="translate(0.8,0.8)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <text className="t-hi" transform="translate(-0.6,-0.6)">
        <textPath href="#sealRing" startOffset="0">
          SWORN REGISTER  SEALED ON SOLANA
        </textPath>
      </text>
      <text className="t-lo" transform="translate(0.6,0.6)">
        <textPath href="#sealRing" startOffset="0">
          SWORN REGISTER  SEALED ON SOLANA
        </textPath>
      </text>
      <g clipPath="url(#sealClip)">
        <rect className="sweep" x="-30" y="0" width="60" height="132" fill="url(#sealSweep)" />
      </g>
    </svg>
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
            className="btn small"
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
              <li key={i} style={{ color: l.ok === false ? "var(--redline)" : undefined }}>
                {l.text}
              </li>
            ))}
          </ul>
        )}
      </div>
      <SealMark embossing={embossing} />
    </div>
  );
}
