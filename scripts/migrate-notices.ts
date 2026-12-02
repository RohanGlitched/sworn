// One-off: split public/notices.json into real notices (state, full record, plus a public view)
// and demonstration notices (public/demo/notices.json, renumbered D-0001… with formerId kept).
// Demonstration notices that were withdrawn because the breach was put back become "cured".
// Idempotent: a store that already has demo/notices.json is left alone.
//   npx tsx scripts/migrate-notices.ts
import { store } from "../worker/context";
import { NOTICE_FILES } from "../lib/core/notices";
import { writeNotices } from "../worker/crier";
import type { Notice } from "../lib/core/types";

async function main() {
  if (await store.readJSON(NOTICE_FILES.demo.area, NOTICE_FILES.demo.key)) {
    console.log("already split; nothing to do");
    return;
  }
  const all = (await store.readJSON<Notice[]>("public", "notices.json")) ?? [];
  if (all.some((n) => n.underReview)) throw new Error("public/notices.json is already a public view; refusing to migrate from it");
  const real = all.filter((n) => !n.demo);
  const demo = all.filter((n) => n.demo).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const map = new Map<string, string>();
  demo.forEach((n, i) => {
    const id = "D-" + String(i + 1).padStart(4, "0");
    map.set(n.id, id);
    n.formerId = n.id;
    n.id = id;
  });
  for (const n of demo) {
    if (n.status === "withdrawn" && /^Cured/.test(n.withdrawnReason ?? "")) n.status = "cured";
    if (n.withdrawnReason) n.withdrawnReason = n.withdrawnReason.replace(/\bN-\d{4}\b/g, (m) => map.get(m) ?? m);
  }
  await writeNotices(true, demo);
  await writeNotices(false, real);
  const runs = (await store.readJSON<any[]>("public", "demo/runs.json")) ?? [];
  let moved = 0;
  for (const r of runs)
    if (r.noticeId && map.has(r.noticeId)) {
      r.noticeId = map.get(r.noticeId);
      moved++;
    }
  await store.writeJSON("public", "demo/runs.json", runs);
  console.log(`real ${real.length} (state + public view), demonstration ${demo.length} renumbered D-0001…D-${String(demo.length).padStart(4, "0")}, ${moved} runs relinked`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
