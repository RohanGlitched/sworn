// critic pass: after a filing is ruled and published, a second bounded model call reads the new or
// changed rulings and the findings and says whether each verdict follows from its evidence. It cannot
// change anything: it gets copies, runs after publication, and its only outputs are
//   1. a private hand-check queue (state/handcheck/critic.json), and
//   2. an agent-log entry with counts (the reason for a flagged ruling is logged only when the ruling is not one
//      that asks the issuer for an answer, so a finding that is still under review is never described in public).
import { asksExplanation } from "../lib/core/publication";
import type { Claim, Ruling } from "../lib/core/types";
import { CRITIC_SYSTEM, CRITIC_SCHEMA, CRITIC_VERSION, criticCandidates, criticUser, parseReviews } from "../lib/extract/critic";
import { geminiJSON } from "../lib/extract/reader";
import { log, store, totals } from "./context";

const QUEUE = "handcheck/critic.json";
export interface HandCheckItem {
  id: string; // claimId@rulingHash
  claimId: string;
  slug: string;
  rule: string;
  verdict: string;
  concern: string;
  reason: string;
  at: string;
  critic: string;
  model: string;
  status: "open" | "checked";
}

let calls = 0;
let callDay = "";
/** The cap counts model calls per UTC day, so a long-running daemon does not stop for good after the first few. */
function rollDay() {
  const d = new Date().toISOString().slice(0, 10);
  if (d !== callDay) {
    callDay = d;
    calls = 0;
  }
}
export const criticCalls = () => (rollDay(), calls);
const maxCalls = () => Number(process.env.CRITIC_MAX_CALLS ?? 40);
const LIMIT_MS = 60_000;

export async function readQueue(): Promise<HandCheckItem[]> {
  return (await store.readJSON<HandCheckItem[]>("state", QUEUE)) ?? [];
}

/** Never throws and never alters `rulings`: the critic is advice, the verdicts are code. */
export async function criticPass(slug: string, rulings: Ruling[], claims: Claim[], before: Map<string, Ruling | undefined>): Promise<void> {
  try {
    if (process.env.CRITIC_OFF === "1" || !process.env.GCP_PROJECT_ID) return;
    const cand = criticCandidates(structuredClone(rulings), before);
    if (!cand.length) return;
    rollDay();
    if (calls >= maxCalls()) {
      await log({ actor: "critic", action: "skipped the second read", reason: `critic: at most ${maxCalls()} model calls per UTC day (CRITIC_MAX_CALLS)`, subject: slug, outputs: `${cand.length} ruling${cand.length === 1 ? "" : "s"} not reviewed` });
      return;
    }
    calls++;
    const byId = new Map(claims.map((c) => [c.id, c] as [string, Claim]));
    const res = await Promise.race([
      geminiJSON({ system: CRITIC_SYSTEM, user: criticUser(cand, byId), schema: CRITIC_SCHEMA }),
      new Promise<{ error: string }>((r) => setTimeout(() => r({ error: `no answer within ${LIMIT_MS / 1000} s` }), LIMIT_MS)),
    ]);
    const r = res as Awaited<ReturnType<typeof geminiJSON>>;
    totals.inputTokens += r.inputTokens ?? 0;
    totals.outputTokens += r.outputTokens ?? 0;
    if ((res as any).error || !r.json) {
      await log({ actor: "critic", action: "second read failed", reason: `critic: ${CRITIC_VERSION}; the verdicts stand as ruled`, subject: slug, outputs: (res as any).error ?? "no answer", calls: r.model ? [{ kind: "vertex", what: `${r.model} generateContent (${CRITIC_VERSION})`, status: 500, ms: r.ms, sha256: r.responseSha256 }] : undefined });
      return;
    }
    const reviews = parseReviews(r.json, cand.map((x) => x.claimId));
    const flagged = reviews.filter((x) => !x.agree);
    const queue = await readQueue();
    const at = new Date().toISOString();
    const added: HandCheckItem[] = [];
    for (const f of flagged) {
      const ru = cand.find((x) => x.claimId === f.claimId)!;
      const id = `${f.claimId}@${(ru.rulingHash ?? "").slice(0, 12)}`;
      if (queue.some((q) => q.id === id)) continue;
      added.push({ id, claimId: f.claimId, slug, rule: ru.rule, verdict: ru.verdict, concern: f.concern, reason: f.reason, at, critic: CRITIC_VERSION, model: r.model, status: "open" });
    }
    if (added.length) await store.writeJSON("state", QUEUE, [...queue, ...added]);
    // the log may say why only for rulings that are published as they are
    const publicWhy = added.filter((a) => !asksExplanation(cand.find((x) => x.claimId === a.claimId)!)).map((a) => `${a.claimId} (${a.rule}, ${a.verdict}): ${a.concern}, ${a.reason}`);
    const heldN = added.length - publicWhy.length;
    await log({
      actor: "critic",
      action: `second read of ${cand.length} ruling${cand.length === 1 ? "" : "s"}`,
      reason: `critic: new or changed verdicts and findings re-read by a second model call (${CRITIC_VERSION}); it cannot change a verdict`,
      subject: slug,
      calls: [{ kind: "vertex", what: `${r.model} generateContent (${CRITIC_VERSION})`, status: 200, ms: r.ms, sha256: r.responseSha256 }],
      outputs: `${reviews.length - flagged.length} agree, ${flagged.length} flagged for hand check${added.length < flagged.length ? ` (${flagged.length - added.length} already queued)` : ""}${publicWhy.length ? " · " + publicWhy.join(" · ").slice(0, 700) : ""}${heldN ? ` · ${heldN} on findings still under review (not described)` : ""}`,
      cost: { inputTokens: r.inputTokens, outputTokens: r.outputTokens },
    });
  } catch (e) {
    await log({ actor: "critic", action: "second read failed", reason: "critic: the verdicts stand as ruled", subject: slug, outputs: (e as Error).message.slice(0, 200) }).catch(() => {});
  }
}
