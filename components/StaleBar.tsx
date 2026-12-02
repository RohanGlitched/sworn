import { getHealth } from "@/lib/server/data";
import { fmtDateTimeUtc } from "@/lib/core/numbers";

/** Shown on every page when the worker has not reported in the last two hours. */
export async function StaleBar() {
  const h = await getHealth();
  const at = h.at ? Date.parse(h.at) : 0;
  if (at && Date.now() - at < 2 * 3600_000) return null;
  return (
    <div className="stale-bar" role="status">
      <div className="wrap">
        {at
          ? `The checking worker last reported at ${fmtDateTimeUtc(h.at)}. Rulings below are from that run; the live sheet on the home page re-checks six claims now.`
          : "The checking worker has not reported yet. Rulings below may be missing."}
      </div>
    </div>
  );
}
