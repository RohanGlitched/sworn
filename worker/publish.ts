// Publishing a ruling set through the publication gate (lib/core/publication.ts).
//  · state/rulings/<filingId>.json   the full set (only the worker reads it)
//  · public/rulings/<filingId>.json  the public projection: a ruling that asks the issuer for an
//    explanation shows only "Under review" until its notice is checked by hand
//  · public/rulings/history/…        earlier verdicts, gated the same way
//  · public/log/<day>.jsonl          log lines that name a withheld claim or repeat its finding are scrubbed
import { gateMap, gateSet, heldId, scrubEntry, type GateMap, type Withheld } from "../lib/core/publication";
import { NOTICE_FILES } from "../lib/core/notices";
import type { FilingMeta, LogEntry, Notice, RulingSet } from "../lib/core/types";
import { store } from "./context";

const FULL = (id: string) => `rulings/${id}.json`;

/** The full ruling set of a filing (state), falling back on the public file from before the gate. */
export async function readFull(filingId: string): Promise<RulingSet | null> {
  const s = await store.readJSON<RulingSet>("state", FULL(filingId));
  if (s) return s;
  const p = await store.readJSON<RulingSet>("public", FULL(filingId));
  // a public file that already carries withheld rulings is not a full set
  return p && !p.rulings.some((r) => r.verdict === "under_review") ? p : null;
}

/** The gate now: open real notices under review, plus every real ruling that asks for an explanation. */
export async function currentGate(extra: RulingSet[] = []): Promise<GateMap> {
  const notices = (await store.readJSON<Notice[]>(NOTICE_FILES.real.area, NOTICE_FILES.real.key)) ?? [];
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  const demoIds = new Set(index.filter((m) => m.demo).map((m) => m.filingId));
  const sets: RulingSet[] = [];
  const have = new Set(extra.map((s) => s.filingId));
  for (const s of extra) if (!demoIds.has(s.filingId)) sets.push(s);
  for (const m of index) {
    if (m.demo || have.has(m.filingId)) continue;
    const s = await readFull(m.filingId);
    if (s) sets.push(s);
  }
  return gateMap(notices, sets);
}

function historyEntry(prev: RulingSet, gate: GateMap) {
  const g = gateSet(prev, gate);
  return { ruledAt: prev.ruledAt, verdicts: g.rulings.map((r) => [r.claimId, r.verdict, r.rulingHash]) };
}

/**
 * Publish one set: the full set to state, its gated projection to public. With `history`, the set
 * it replaces is kept as a dated history entry (gated).
 */
export async function publishSet(set: RulingSet, opts: { history?: boolean; gate?: GateMap } = {}) {
  const gate = opts.gate ?? (await currentGate([set]));
  if (opts.history) {
    const prev = await readFull(set.filingId);
    if (prev) await store.writeJSON("public", `rulings/history/${set.filingId}/${prev.ruledAt.replace(/[:.]/g, "-")}.json`, historyEntry(prev, gate));
  }
  await store.writeJSON("state", FULL(set.filingId), set);
  await store.writeJSON("public", FULL(set.filingId), gateSet(set, gate));
}

/**
 * Re-apply the gate everywhere after notices change: every public ruling set, its history and the
 * public log. Files are written only when their content changes.
 */
export async function regateAll(): Promise<{ withheld: number; rewritten: number }> {
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  const gate = await currentGate();
  let rewritten = 0;
  const withheld: Withheld[] = [];
  // Claim ids that were ever withheld live in private state: a withheld row's real id must never sit
  // in public next to "under review", not even after the notice is withdrawn.
  const everHeld = new Set<string>((await store.readJSON<string[]>("state", "held-ids.json")) ?? []);
  const everBefore = everHeld.size;
  for (const m of index) {
    const full = await readFull(m.filingId);
    if (!full) continue;
    if (!m.demo) for (const r of full.rulings) if (gate.has(r.claimId)) { everHeld.add(r.claimId); withheld.push({ claimId: r.claimId, headline: r.headline, slug: m.slug, notice: gate.get(r.claimId) }); }
    const pub = m.demo ? full : gateSet(full, gate);
    const before = await store.readText("public", FULL(m.filingId));
    const after = JSON.stringify(pub, null, 2);
    if (before === null || JSON.stringify(JSON.parse(before)) !== JSON.stringify(pub)) {
      await store.writeJSON("state", FULL(m.filingId), full);
      await store.writeJSON("public", FULL(m.filingId), pub);
      rewritten++;
    }
    void after;
    if (m.demo) continue;
    for (const k of await store.list("public", `rulings/history/${m.filingId}`)) {
      const h = await store.readJSON<{ ruledAt: string; verdicts: [string, string, string][] }>("public", k);
      if (!h) continue;
      let changed = false;
      const verdicts = h.verdicts.map(([id, v, hash]) => {
        if (id.startsWith("held-")) return [id, v, hash] as [string, string, string];
        // a row that was withheld at the time (or is now) shows only its opaque id
        if (v === "under_review" || (gate.has(id) && v !== "under_review")) {
          everHeld.add(id);
          changed = true;
          return [heldId(hash), "under_review", hash] as [string, string, string];
        }
        return [id, v, hash] as [string, string, string];
      });
      if (changed) {
        await store.writeJSON("public", k, { ...h, verdicts });
        rewritten++;
      }
    }
  }
  if (everHeld.size !== everBefore) await store.writeJSON("state", "held-ids.json", [...everHeld].sort());
  const seen = new Set(withheld.map((w) => w.claimId));
  for (const id of everHeld) if (!seen.has(id)) withheld.push({ claimId: id, headline: "" });
  rewritten += await scrubLogs(withheld);
  return { withheld: withheld.length, rewritten };
}

/** Scrub the public log of withheld claims' findings (claim ids stay; the finding goes). */
export async function scrubLogs(withheld: Withheld[]): Promise<number> {
  if (!withheld.length) return 0;
  let n = 0;
  for (const k of await store.list("public", "log")) {
    const text = await store.readText("public", k);
    if (!text) continue;
    const lines = text.split("\n");
    let changed = false;
    const out = lines.map((l) => {
      if (!l.trim()) return l;
      try {
        const e = JSON.parse(l) as LogEntry;
        const s2 = scrubEntry(e, withheld);
        if (JSON.stringify(s2) !== JSON.stringify(e)) {
          changed = true;
          return JSON.stringify(s2);
        }
      } catch {}
      return l;
    });
    if (changed) {
      await store.writeText("public", k, out.join("\n"));
      n++;
    }
  }
  return n;
}
