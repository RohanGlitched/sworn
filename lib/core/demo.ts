// Rules of the public "Stage the breach" button, shared by the site and the worker.
/** The demonstration filing's slug. It sits outside the register (filings/index.json does not list it). */
export const DEMO_SLUG = "sworn-demo";
export const STAGE_AMOUNT = 5_000_000;
export const CURE_AFTER_MS = 120_000;
export const MIN_GAP_MS = 10 * 60_000;
export const MAX_PER_DAY = 40;

export interface DemoRun {
  id: string;
  trigger: string;
  /** where the worker ran (the VM's label, or the machine name) */
  host?: string;
  requestedAt?: string;
  sentAt?: string;
  confirmedAt?: string;
  stageTx?: string;
  detectedAt?: string;
  detectedBy?: "subscription" | "poll";
  ruledAt?: string;
  verdict?: string;
  noticeId?: string;
  noticeAt?: string;
  sealTx?: string;
  sealedAt?: string;
  cureTx?: string;
  curedAt?: string;
  cureRuledAt?: string;
  cureVerdict?: string;
  withdrawalSealTx?: string;
  ms?: { detect?: number; detectFromSend?: number; notice?: number; seal?: number; cureDetect?: number };
  error?: string;
}

export interface DemoRequest {
  id: string;
  at: string;
  status: "queued" | "running" | "done" | "refused";
  runId?: string;
  why?: string;
}

/** May a new public staging start now? One every 10 minutes, at most 40 a UTC day. Bench runs don't count. */
export function slotFor(all: DemoRun[], now = Date.now()): { ok: boolean; why: string; nextAt?: string } {
  const pub = all.filter((r) => !/bench/.test(r.trigger));
  const busy = pub.find((r) => r.sentAt && !r.cureRuledAt && !r.error && now - new Date(r.sentAt).getTime() < 15 * 60_000);
  if (busy) return { ok: false, why: `Run ${busy.id} is still in progress.` };
  const last = pub.find((r) => r.sentAt);
  if (last && now - new Date(last.sentAt!).getTime() < MIN_GAP_MS) {
    const next = new Date(new Date(last.sentAt!).getTime() + MIN_GAP_MS).toISOString();
    return { ok: false, why: "One staging every 10 minutes.", nextAt: next };
  }
  const day = new Date(now).toISOString().slice(0, 10);
  const today = pub.filter((r) => r.sentAt?.startsWith(day)).length;
  if (today >= MAX_PER_DAY) return { ok: false, why: `The daily cap of ${MAX_PER_DAY} stagings is reached; it resets at 00:00 UTC.` };
  return { ok: true, why: "A slot is free." };
}
