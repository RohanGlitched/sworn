import type { Verdict } from "@/lib/core/types";
import { VERDICT_LONG } from "@/lib/view/ui";

export function Strip({ marks, label }: { marks: Verdict[]; label?: string }) {
  const counts: Partial<Record<Verdict, number>> = {};
  for (const m of marks) counts[m] = (counts[m] ?? 0) + 1;
  const aria = label ?? (Object.entries(counts) as [Verdict, number][]).map(([v, n]) => `${n} ${VERDICT_LONG[v]}`).join(", ");
  return (
    <span className="strip" role="img" aria-label={aria}>
      {marks.map((m, i) => (
        <span key={i} className={`mark m-${m}`} />
      ))}
    </span>
  );
}

export function Legend() {
  const items: Verdict[] = ["holds", "differs", "doesnt_add_up", "changed", "cant_check", "under_review"];
  return (
    <div className="legend">
      {items.map((v) => (
        <span key={v}>
          <span className={`mark m-${v}`} aria-hidden="true" />
          {VERDICT_LONG[v]}
        </span>
      ))}
    </div>
  );
}
