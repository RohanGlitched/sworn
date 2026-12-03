import Link from "next/link";
import type { ReactNode } from "react";

type Variant = "inline" | "center" | "ledger" | "feature";

/**
 * The header of an inner page. Each page picks its own shape so the tops don't repeat:
 * inline (title and actions share a line), center (a short, centred introduction), ledger (a small
 * label above the title, actions under the lede) and feature (the title beside one live figure).
 */
export function PageHead({ crumb, title, lede, side, id, variant, kicker, aside }: { crumb?: { href?: string; label: string }[]; title: ReactNode; lede?: ReactNode; side?: ReactNode; id?: string; variant?: Variant; kicker?: ReactNode; aside?: ReactNode }) {
  return (
    <header className={`ph${variant ? " ph-" + variant : ""}`}>
      <div className="wrap">
        {crumb?.length ? (
          <nav className="ph-crumb" aria-label="Breadcrumb">
            {crumb.map((c, i) => (
              <span key={i} style={{ display: "contents" }}>
                {i ? <span className="sep" aria-hidden="true">/</span> : null}
                {c.href ? <Link href={c.href}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}
              </span>
            ))}
          </nav>
        ) : null}
        {kicker ? <p className="ph-kick">{kicker}</p> : null}
        <div className="ph-row">
          <div className="ph-t">
            <h1 className="h-page" id={id}>
              {title}
            </h1>
            {lede ? <p className="lede">{lede}</p> : null}
          </div>
          {side ? <div className="ph-side">{side}</div> : null}
          {aside ? <div className="ph-aside">{aside}</div> : null}
        </div>
      </div>
    </header>
  );
}
