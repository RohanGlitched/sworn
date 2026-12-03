import { getHealth } from "@/lib/server/data";
import { fmtDateTimeUtc } from "@/lib/core/numbers";
import { I } from "./Icons";

/** Shown when the checking worker has not reported in the last two hours (as of the page's last rebuild). */
export async function StaleBar() {
  const h = await getHealth();
  const at = h.at ? Date.parse(h.at) : 0;
  if (at && Date.now() - at < 2 * 3600_000) return null;
  return (
    <div className="stale" role="status">
      <div className="wrap">
        <I name="clock" />
        <span>
          {at
            ? `The checking worker last reported at ${fmtDateTimeUtc(h.at)}. Each ruling says when it was checked.`
            : "The checking worker has not reported yet, so some rulings may be missing."}
        </span>
      </div>
    </div>
  );
}
