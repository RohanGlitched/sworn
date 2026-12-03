import Link from "next/link";
import { getRegister, getSeal } from "@/lib/server/data";
import { fmtDateTimeUtc, fmtInt } from "@/lib/core/numbers";
import { CG_API, GT_SITE, explorerAccount, explorerTx, short } from "@/lib/view/ui";
import { Logo } from "./Logo";
import { ToTopInline } from "./ToTop";

const COLS: { title: string; links: [string, string][] }[] = [
  {
    title: "The register",
    links: [
      ["/register", "Every filing"],
      ["/filings/jito", "The Jito ruling"],
      ["/notices", "Notices"],
      ["/agent", "The bench and agent log"],
      ["/demo", "Demonstration filing"],
    ],
  },
  {
    title: "Docs",
    links: [
      ["/docs", "Start here"],
      ["/docs#rule-1", "The 12 rules"],
      ["/docs#verifiers", "Verifier schedule"],
      ["/docs#sources", "Data sources"],
      ["/docs#api", "API reference"],
      ["/docs#limits", "Limits and the eval"],
    ],
  },
  {
    title: "Sworn",
    links: [
      ["/pricing", "Pricing"],
      ["/about", "About"],
      ["/about#independence", "Independence policy"],
      ["/about#reply", "Asking issuers to explain"],
      ["/about#corrections", "Corrections"],
    ],
  },
  {
    title: "Machine-readable",
    links: [
      ["/api/rulings", "Every ruling, as JSON"],
      ["/api/notices", "Notices, as JSON"],
      ["/api/seal", "The latest seal and its leaves"],
      ["/api/declared-wallets", "Declared wallets, as JSON"],
      ["/api/health", "Worker health"],
    ],
  },
];

export async function Footer() {
  const [seal, reg] = await Promise.all([getSeal(), getRegister()]);
  const build = process.env.SWORN_BUILD || "local";
  const filings = reg.rows.filter((r) => !r.meta.demo).length;
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-top">
          <div className="foot-say">
            <p className="foot-line serif">Each claim the reader found, its ruling, and the calls behind it.</p>
            <p className="soft small">
              {fmtInt(filings)} Solana filings on the register, last run {fmtDateTimeUtc(reg.at)}. Free to read, free to check.
            </p>
            <div className="actions">
              <Link href="/register" className="btn btn-paper">
                Open the register
              </Link>
              <Link href="/docs" className="btn">
                Read the docs
              </Link>
            </div>
          </div>
          <div className="foot-seal" aria-label="The register's latest seal">
            <Logo size={44} />
            {seal ? (
              <dl>
                <dt>Latest seal</dt>
                <dd>
                  {seal.id}, {fmtInt(seal.count)} rulings
                </dd>
                <dt>Merkle root</dt>
                <dd className="code">{short(seal.root, 8)}</dd>
                <dt>Memo on Solana {seal.cluster}</dt>
                <dd>{seal.tx ? <a href={explorerTx(seal.tx, seal.cluster)}>{short(seal.tx, 6)}</a> : "not written yet"}</dd>
                <dt>Notary key</dt>
                <dd>{seal.signer ? <a href={explorerAccount(seal.signer, seal.cluster)}>{short(seal.signer, 5)}</a> : "not set"}</dd>
              </dl>
            ) : (
              <p className="small soft">Not sealed yet.</p>
            )}
          </div>
        </div>
        <nav className="foot-cols" aria-label="Site map">
          {COLS.map((c) => (
            <div key={c.title}>
              <h2 className="foot-h">{c.title}</h2>
              <ul>
                {c.links.map(([href, label]) => (
                  <li key={href}>
                    {href.startsWith("/api") ? <a href={href}>{label}</a> : <Link href={href}>{label}</Link>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="foot-fine">
          <p className="attrib">
            Data provided by <a href={CG_API}>Coingecko</a>. On-chain data provided by <a href={GT_SITE}>GeckoTerminal</a> and Solana mainnet RPC. Filings are published by Blockworks under the Token Transparency Framework; Sworn is not affiliated with Blockworks, Coingecko or any issuer.
          </p>
          <p className="tiny soft">
            A ruling is an automated comparison of a published filing with public chain and market data. It is not a legal finding, an audit opinion or investment advice. Seals are written to Solana devnet in this first phase. Build {build}.
          </p>
          <div className="foot-end">
            <Link href="/" className="brand" aria-label="Sworn, home">
              <Logo size={24} />
              <span>Sworn</span>
            </Link>
            <ToTopInline />
          </div>
        </div>
      </div>
    </footer>
  );
}
