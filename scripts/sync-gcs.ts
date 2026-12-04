// Copy the local data/ tree to the GCS bucket (keyless: gcloud login locally, metadata server
// on the VM). Only files that differ are written. state/cache and state/bw (Coingecko and page
// caches) stay local.
//   npx tsx scripts/sync-gcs.ts [--dry]
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { loadEnv } from "../lib/core/env";
import { GcsStore } from "../lib/core/gcs";
import { dataRoot, type Area } from "../lib/core/store";

loadEnv();

function walk(dir: string, rel = ""): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(path.join(dir, e.name), r));
    else if (!e.name.includes(".tmp-")) out.push(r);
  }
  return out;
}

async function retry<T>(f: () => Promise<T>, n = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (i >= n) throw e;
      await new Promise((r) => setTimeout(r, 1000 * i));
    }
  }
}

async function main() {
  const bucket = process.env.GCS_BUCKET;
  if (!bucket) throw new Error("GCS_BUCKET is not set");
  const dry = process.argv.includes("--dry");
  // data/public in the repo is the public-id form of the register (scripts/publish-snapshot.ts): pushing it would overwrite the
  // bucket's internal ids and held claims. The worker writes the bucket itself; this script is for a first seed only.
  if (!dry && !process.argv.includes("--seed-empty-bucket")) throw new Error("Refusing to push data/ to the bucket: the committed snapshot is the public form. Use --dry, or --seed-empty-bucket for a bucket that holds no register.");
  const gcs = new GcsStore(bucket);
  let wrote = 0;
  let same = 0;
  for (const area of ["public", "state"] as Area[]) {
    const root = path.join(dataRoot(), area);
    let files: string[] = [];
    try {
      files = walk(root);
    } catch {
      continue;
    }
    files = files.filter((f) => !(area === "state" && (f.startsWith("cache/") || f.startsWith("bw/"))));
    const queue = [...files];
    const worker = async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        const local = readFileSync(path.join(root, f), "utf8");
        const remote = await retry(() => gcs.readText(area, f));
        if (remote === local) {
          same++;
          continue;
        }
        if (!dry) await retry(() => gcs.writeText(area, f, local));
        wrote++;
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    console.log(`${area}: ${files.length} files (${(files.reduce((s, f) => s + statSync(path.join(root, f)).size, 0) / 1e6).toFixed(1)} MB)`);
  }
  console.log(`${dry ? "would write" : "wrote"} ${wrote}, unchanged ${same}, bucket gs://${bucket}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
