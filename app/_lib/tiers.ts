// The fee schedule. Only the public register is live; the paid plans are planned and not on sale.
export const TIERS = [
  { id: "public", tier: "Public register", who: "Everyone", price: "Free", per: "", state: "Live", job: ["Every ruling, notice and seal", "The JSON API and the agent log", "Verify any seal in your browser"], cta: { href: "/register", label: "Open the register" } },
  { id: "analyst", tier: "Analyst", who: "Fund analysts and researchers", price: "$249", per: "a month", state: "Planned", job: ["Follow 50 tokens", "An alert when a ruling changes", "CSV export of rulings and exhibits"], cta: { href: "/pricing#analyst", label: "Read the Analyst plan" } },
  { id: "desk", tier: "Desk", who: "Listing and compliance teams", price: "$1,500", per: "a month", state: "Planned", job: ["Unlimited tokens and webhooks", "Audit export with Merkle proofs", "New filings ruled within 24 hours"], cta: { href: "/pricing#desk", label: "Read the Desk plan" } },
  { id: "issuer", tier: "Issuer", who: "Foundations and investor relations", price: "$750", per: "a month per token", state: "Planned", job: ["Countersign declared wallets", "A pre-check before you file", "A reply shown next to each notice"], cta: { href: "/pricing#issuer", label: "Read the Issuer plan" } },
];
