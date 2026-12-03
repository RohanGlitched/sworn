// The hourly job: examine every filing (staged), seal and publish the register together, then
// notices and their seals. Run by the daemon in a child process (`worker/run.ts hourly`), so the
// demonstration queue and the watchers keep their own lane.
import { log, store } from "./context";
import type { FilingMeta } from "../lib/core/types";

export async function hourlyRun(only?: string[], trigger = process.env.SWORN_TRIGGER || "trigger: schedule (hourly)") {
  const { examineFiling, writeRegister } = await import("./examiner");
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  let filings = 0;
  for (const m of index) {
    if (only && !only.includes(m.slug)) continue;
    try {
      await examineFiling(m.slug, { trigger, stage: true, only: undefined });
      filings++;
    } catch (e) {
      await log({ actor: "examiner", action: "run failed; last good ruling kept", reason: `${trigger} · job isolation (one token's failure never stops the fleet)`, subject: m.slug, outputs: (e as Error).message });
    }
  }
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
