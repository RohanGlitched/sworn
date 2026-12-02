import Link from "next/link";
import { TIERS } from "@/app/_lib/tiers";

/** The plans as one printed fee schedule: a row per plan, not a row of cards. */
export function FeeSchedule({ detail }: { detail?: Record<string, string> }) {
  return (
    <div className="fees paper">
      <div className="fees-head">
        <p className="fees-title">Schedule of fees</p>
        <p className="small">Fees buy speed, volume and tools. No fee changes, hides or delays a ruling or a notice.</p>
      </div>
      <table className="fees-table">
        <thead>
          <tr>
            <th scope="col">Plan</th>
            <th scope="col">What it buys</th>
            <th scope="col" className="r">
              Fee
            </th>
          </tr>
        </thead>
        <tbody>
          {TIERS.map((t) => (
            <tr key={t.id} id={detail ? t.id : undefined} className={t.state === "Live" ? "is-live" : undefined}>
              <th scope="row">
                <span className="fees-plan">{t.tier}</span>
                <span className="small fees-who">{t.who}</span>
                <span className={`fees-state small${t.state === "Live" ? " live" : ""}`}>{t.state === "Live" ? "Live now" : "Planned, not on sale"}</span>
              </th>
              <td>
                <ul className="small">
                  {t.job.map((j) => (
                    <li key={j}>{j}</li>
                  ))}
                </ul>
                {detail?.[t.id] ? <p className="small fees-why">{detail[t.id]}</p> : null}
                {t.state === "Live" ? (
                  <Link className="textlink small" href={t.cta.href}>
                    {t.cta.label}
                  </Link>
                ) : null}
              </td>
              <td className="r fees-price">
                <b>{t.price}</b>
                {t.per ? <span className="small">{t.per}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
