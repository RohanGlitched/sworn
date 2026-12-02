import Link from "next/link";
import { getSeal } from "@/lib/server/data";
import { CG_API, GT_SITE, explorerAccount, short } from "@/lib/view/ui";
import { Wordmark } from "./Wordmark";

export async function Footer() {
  const seal = await getSeal();
  const build = process.env.SWORN_BUILD || "local";
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="cols">
          <div>
            <div className="wordmark" style={{ minHeight: 0, marginBottom: 8 }}>
              <Wordmark size={22} />
              Sworn
            </div>
            <p className="soft" style={{ maxWidth: "34ch" }}>
              An independent register that checks Token Transparency Filings against Coingecko and the Solana chain, and shows the evidence for every ruling.
            </p>
            <p className="attrib">
              Data provided by <a href={CG_API}>Coingecko</a>. On-chain data provided by <a href={GT_SITE}>GeckoTerminal</a> and Solana mainnet RPC.
            </p>
          </div>
          <div>
            <h4>The register</h4>
            <ul>
              <li><Link href="/register">All filings</Link></li>
              <li><Link href="/filings/jito">Jito ruling</Link></li>
              <li><Link href="/notices">Notices</Link></li>
              <li><Link href="/agent">Agent log</Link></li>
              <li><Link href="/demo">Demonstration filing</Link></li>
            </ul>
          </div>
          <div>
            <h4>Rules and terms</h4>
            <ul>
              <li><Link href="/docs">The rules of the register</Link></li>
              <li><Link href="/docs#verifiers">Verifier schedule</Link></li>
              <li><Link href="/docs#sources">Data sources</Link></li>
              <li><Link href="/docs#limits">What Sworn cannot swear to</Link></li>
              <li><Link href="/pricing">Pricing</Link></li>
            </ul>
          </div>
          <div>
            <h4>Independence and reply</h4>
            <ul>
              <li><Link href="/about#independence">Independence policy</Link></li>
              <li><Link href="/about#reply">Right of reply</Link></li>
              <li><Link href="/about#corrections">Corrections and changelog</Link></li>
            </ul>
            <p className="small soft" style={{ marginTop: 10 }}>
              Notary (Solana devnet):{" "}
              {seal?.signer ? <a href={explorerAccount(seal.signer, "devnet")}>{short(seal.signer, 6)}</a> : "not set"}
            </p>
          </div>
        </div>
        <div className="fine">
          <span>Build {build}</span>
          <span>Seals are written to Solana devnet while the register is in its first phase.</span>
          <span>The demonstration filing is labelled wherever it appears.</span>
          <span>Not investment advice. Rulings describe on-chain facts, not intent.</span>
        </div>
      </div>
    </footer>
  );
}
