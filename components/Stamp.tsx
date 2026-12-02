import type { Verdict } from "@/lib/core/types";
import { STAMP_WORD, rotFor } from "@/lib/view/ui";

/** A rubber stamp. Can't check gets the yellow sticker instead of ink. */
export function Stamp({ verdict, id, small, notNow }: { verdict: Verdict; id: string; small?: boolean; notNow?: boolean }) {
  if (notNow) {
    return (
      <span className={`stamp v-notnow${small ? " small" : ""}`} style={{ ["--rot" as any]: `${rotFor(id)}deg` }}>
        Not checked now
      </span>
    );
  }
  if (verdict === "cant_check") return <span className="tabword">Can't check</span>;
  return (
    <span className={`stamp v-${verdict}${small ? " small" : ""}`} style={{ ["--rot" as any]: `${rotFor(id)}deg` }}>
      {STAMP_WORD[verdict]}
    </span>
  );
}
