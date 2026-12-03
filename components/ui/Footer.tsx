import Link from "next/link";
import { STANDING_DISCLAIMER } from "@/lib/core/types";
import { CONTACT_URL } from "@/lib/core/notices";
import { CG_API, GT_SITE } from "@/lib/view/ui";
import { Mark } from "./Icons";
import { AgentStatus } from "./AgentStatus";

const COLS: { h: string; links: { href: string; label: string; ext?: boolean }[] }[] = [
  {
    h: "Product",
    links: [
      { href: "/register", label: "Register" },
      { href: "/notices", label: "Notices" },
      { href: "/agent", label: "Agent console" },
      { href: "/demo", label: "Live demo" },
      { href: "/pricing", label: "Pricing" },
    ],
  },
  {
    h: "Method",
    links: [
      { href: "/docs#rules", label: "Rules" },
      { href: "/docs#verdicts", label: "Verdicts" },
      { href: "/docs#verifiers", label: "Verifiers" },
      { href: "/docs#verify", label: "Verify a seal" },
      { href: "/docs#eval", label: "Extraction eval" },
      { href: "/accuracy", label: "Accuracy and errata" },
    ],
  },
  {
    h: "Issuers",
    links: [
      { href: "/docs#reply", label: "Reply to a notice" },
      { href: "/docs#notices", label: "Notice policy" },
      { href: "/docs#api-declared-wallets", label: "Declared wallets API" },
      { href: "/about", label: "About Sworn" },
      { href: CONTACT_URL, label: "Contact", ext: true },
    ],
  },
  {
    h: "Data",
    links: [
      { href: CG_API, label: "Coingecko API", ext: true },
      { href: GT_SITE, label: "GeckoTerminal", ext: true },
      { href: "https://solana.com", label: "Solana", ext: true },
      { href: "https://blockworks.com/token-transparency", label: "Blockworks filings", ext: true },
    ],
  },
];

export function Footer() {
  const build = process.env.SWORN_BUILD ?? "local";
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-top">
          <div className="foot-brand">
            <Link className="brand" href="/" aria-label="Sworn home">
              <Mark />
              <span>Sworn</span>
            </Link>
            <p>A public register of Solana token disclosure filings, checked against Coingecko and the chain, with every ruling sealed on Solana devnet.</p>
            <AgentStatus />
          </div>
          <nav className="foot-cols" aria-label="Footer">
            {COLS.map((c) => (
              <div key={c.h}>
                <h3>{c.h}</h3>
                {c.links.map((l) =>
                  l.ext ? (
                    <a key={l.label} href={l.href} rel="noopener">
                      {l.label}
                    </a>
                  ) : (
                    <Link key={l.label} href={l.href}>
                      {l.label}
                    </Link>
                  ),
                )}
              </div>
            ))}
          </nav>
        </div>
        <div className="foot-bottom">
          <p className="legal">
            {STANDING_DISCLAIMER} Data provided by <a href={CG_API}>Coingecko</a>. On-chain data provided by <a href={GT_SITE}>GeckoTerminal</a> and Solana mainnet RPC. Filings from the{" "}
            <a href="https://blockworks.com/token-transparency">Blockworks Token Transparency</a> register.
          </p>
          <div className="foot-meta">
            <span>Build {build}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
