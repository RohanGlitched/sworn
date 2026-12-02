// Save the mainnet transactions the regression tests read (read-only getTransaction, jsonParsed).
//   npx tsx scripts/fetch-fixtures.ts <signature> [...]
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadEnv } from "../lib/core/env";
import { getTx } from "../lib/core/rpc";

loadEnv();
async function main() {
  const dir = path.join(process.cwd(), "fixtures", "tx");
  mkdirSync(dir, { recursive: true });
  for (const sig of process.argv.slice(2)) {
    const r = await getTx(sig);
    if (!r.ok || !r.result) throw new Error(`${sig}: ${r.error}`);
    writeFileSync(path.join(dir, `${sig}.json`), JSON.stringify(r.result));
    console.log("saved", sig.slice(0, 10));
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
