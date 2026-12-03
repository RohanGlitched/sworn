// The hourly job: examine every filing (staged), seal and publish the register together, then
// notices and their seals. Run by the daemon in a child process (`worker/run.ts hourly`), so the
// demonstration queue and the watchers keep their own lane.
import { log, store } from "./context";
import type { FilingMeta } from "../lib/core/types";
import { withDeadline } from "../lib/core/deadline";

/** One filing never holds the run: past this its last good ruling is kept and the next filing starts. */
export const FILING_LIMIT_MS = Number(process.env.SWORN_FILING_LIMIT_MS || 5 * 60_000);

/** Credits this run may spend: what is left of the month's share, spread over the hours left, with room for a full refresh. */
export function runCapFor(used: number, share: number, now = new Date()): number {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  const hoursLeft = Math.max(1, (end - now.getTime()) / 3600_000);
  const perHour = Math.max(0, share - used) / hoursLeft;
  return Math.round(Math.min(300, Math.max(15, perHour * 3)));
}

/** Time the filings may take together; past it the rest keep their last ruling and the run still seals and publishes. */
export const RUN_BUDGET_MS = Number(process.env.SWORN_RUN_BUDGET_MS || 33 * 60_000);

/** Filings that finished last time go first (oldest first); ones that hit their limit go after, oldest attempt first. */
export function examineOrder(slugs: string[], seen: Record<string, { ok: boolean; at: string }>): string[] {
  return [...slugs].sort((a, b) => {
    const x = seen[a], y = seen[b];
    const fa = x && !x.ok ? 1 : 0, fb = y && !y.ok ? 1 : 0;
    if (fa !== fb) return fa - fb;
    return (x?.at ?? "") < (y?.at ?? "") ? -1 : (x?.at ?? "") > (y?.at ?? "") ? 1 : slugs.indexOf(a) - slugs.indexOf(b);
  });
}

export async function hourlyRun(only?: string[], trigger = process.env.SWORN_TRIGGER || "trigger: schedule (hourly)") {
  if (!process.env.CG_RUN_CAP) {
    const credits = (await store.readJSON<Record<string, number>>("state", "credits.json").catch(() => null)) ?? {};
    const cap = runCapFor(credits[new Date().toISOString().slice(0, 7)] ?? 0, Number(process.env.CG_MONTHLY_SHARE || 60000));
    process.env.CG_RUN_CAP = String(cap);
    await log({ actor: "scheduler", action: `Coingecko cap for this run: ${cap} credits`, reason: "what is left of the monthly share, spread over the hours left" });
  }
  const { examineFiling, writeRegister } = await import("./examiner");
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  let filings = 0;
  const seen = (await store.readJSON<Record<string, { ok: boolean; at: string }>>("state", "daemon/examined.json").catch(() => null)) ?? {};
  const order = examineOrder(index.map((m) => m.slug), seen);
  const t0 = Date.now();
  const skipped: string[] = [];
  for (const slug of order) {
    if (only && !only.includes(slug)) continue;
    if (Date.now() - t0 > RUN_BUDGET_MS) {
      skipped.push(slug);
      continue;
    }
    try {
      await withDeadline(FILING_LIMIT_MS, "examining " + slug, () => examineFiling(slug, { trigger, stage: true, only: undefined }));
      filings++;
      seen[slug] = { ok: true, at: new Date().toISOString() };
    } catch (e) {
      seen[slug] = { ok: false, at: new Date().toISOString() };
      await log({ actor: "examiner", action: "run failed; last good ruling kept", reason: `${trigger} · job isolation (one token's failure never stops the fleet)`, subject: slug, outputs: (e as Error).message });
    }
    await store.writeJSON("state", "daemon/examined.json", seen).catch(() => {});
  }
  if (skipped.length) await log({ actor: "scheduler", action: `${skipped.length} filings keep their last ruling this hour`, reason: "the run's time budget for filings was used up; they go first next hour", outputs: skipped.join(", ") });
  const { sealChanged, sealNotices } = await import("./notary");
  await sealChanged();
  await writeRegister();
  const { fileNotices } = await import("./crier");
  const notices = await fileNotices({ trigger });
  await sealNotices();
  // the notices just filed give withheld rulings their numbers; the register is rebuilt on the gated sets
  const { regateAll } = await import("./publish");
  const g = await regateAll();
  await writeRegister();
  const seal = await store.readJSON<{ id: string }>("public", "seals/latest.json");
  return { filings, sealId: seal?.id ?? null, noticesAdded: notices.added.length, withheld: g.withheld };
}
