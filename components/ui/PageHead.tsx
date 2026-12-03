import Link from "next/link";
import type { ReactNode } from "react";

/** The header of an inner page: a breadcrumb, the title, one line of lede and optional actions. */
export function PageHead({ crumb, title, lede, side, id }: { crumb?: { href?: string; label: string }[]; title: ReactNode; lede?: ReactNode; side?: ReactNode; id?: string }) {
  return (
    <header className="ph">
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
        <div className="ph-row">
          <div>
            <h1 className="h-page" id={id}>
              {title}
            </h1>
            {lede ? <p className="lede">{lede}</p> : null}
          </div>
          {side ? <div className="ph-side">{side}</div> : null}
        </div>
      </div>
    </header>
  );
}
