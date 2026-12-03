import type { Ruling } from "@/lib/core/types";

/** Identical rulings on neighbouring claims (same rule, verdict and headline, same section) print once, ×N. */
export function mergeGroups(
  order: string[],
  rulings: Record<string, Ruling | undefined>,
  claims: Record<string, { section?: string | number | null } | undefined>,
): { lead: Record<string, string[]>; follower: Set<string> } {
  const lead: Record<string, string[]> = {};
  const follower = new Set<string>();
  const seen = new Map<string, string>();
  for (const id of order) {
    const r = rulings[id];
    if (!r || r.verdict === "under_review") continue;
    const key = [claims[id]?.section ?? "", r.rule, r.verdict, r.headline].join("|");
    const first = seen.get(key);
    if (first) {
      lead[first].push(id);
      follower.add(id);
    } else {
      seen.set(key, id);
      lead[id] = [id];
    }
  }
  return { lead, follower };
}
