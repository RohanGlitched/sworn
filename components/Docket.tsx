import Link from "next/link";
import type { ReactNode } from "react";

export interface DocketItem {
  n: ReactNode;
  label: string;
  href?: string;
  tone?: "find" | "seal";
}

/** One typed docket line on a paper strip: the register's counts, read from the published files. */
export function Docket({ head, items, foot, className }: { head: ReactNode; items: DocketItem[]; foot?: ReactNode; className?: string }) {
  return (
    <div className={`docket-line${className ? " " + className : ""}`}>
      <div className="dl-strip paper">
        <p className="dl-head">{head}</p>
        <ul className="dl-items">
          {items.map((x) => {
            const body = (
              <>
                <b>{x.n}</b> <span>{x.label}</span>
              </>
            );
            return (
              <li key={x.label} className={x.tone ? `t-${x.tone}` : undefined}>
                {x.href ? <Link href={x.href}>{body}</Link> : body}
              </li>
            );
          })}
        </ul>
      </div>
      {foot ? <div className="dl-foot">{foot}</div> : null}
    </div>
  );
}
