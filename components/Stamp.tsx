import type { Verdict } from "@/lib/core/types";
import { STAMP_WORD, rotFor } from "@/lib/view/ui";

/** A rubber stamp. Every verdict, Can't check included, is the same double-ruled stamp in its own ink. */
export function Stamp({ verdict, id, small, notNow }: { verdict: Verdict; id: string; small?: boolean; notNow?: boolean }) {
  if (notNow) {
    return (
      <span className={`stamp v-notnow${small ? " small" : ""}`} style={{ ["--rot" as any]: `${rotFor(id)}deg` }}>
        Not checked now
      </span>
    );
  }
  return (
    <span className={`stamp v-${verdict}${small ? " small" : ""}`} style={{ ["--rot" as any]: `${rotFor(id)}deg` }}>
      {STAMP_WORD[verdict]}
    </span>
  );
}
