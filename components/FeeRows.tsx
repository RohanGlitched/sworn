import Link from "next/link";

export function FeeRows() {
  const rows = [
    { tier: "Public register", who: "Everyone", job: "Every ruling, notice and seal, with RSS and the JSON API.", price: "Free", action: { href: "/register", label: "Open the register" } },
    { tier: "Analyst", who: "Fund analysts and researchers", job: "Follow 50 tokens, an alert when a ruling changes, CSV export, re-run any check.", price: "$249 / month", action: { href: "/pricing#analyst", label: "Follow 50 tokens" } },
    { tier: "Desk", who: "Exchange listing and compliance teams", job: "Unlimited tokens, webhooks, audit export with proofs, review of a new filing within 24 h.", price: "$1,500 / month", action: { href: "/pricing#desk", label: "Ask for a Desk trial" } },
    { tier: "Issuer", who: "Foundations and investor relations", job: "Countersign declared wallets, a reply desk, and a pre-check before you file.", price: "$750 / month per token", action: { href: "/pricing#issuer", label: "Countersign your filing" } },
  ];
  return (
    <div>
      {rows.map((r) => (
        <div className="fee" key={r.tier} id={r.tier.toLowerCase().split(" ")[0]}>
          <div>
            <div style={{ fontWeight: 700 }}>{r.tier}</div>
            <div className="small soft">{r.who}</div>
          </div>
          <div className="small">{r.job}</div>
          <div className="price num">{r.price}</div>
          <Link className="btn small" href={r.action.href}>
            {r.action.label}
          </Link>
        </div>
      ))}
    </div>
  );
}
