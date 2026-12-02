// Worker entry: `npm run worker -- <command> [slug|all] [--force]`
// Commands: ingest · discover · read · examine · notices · seal · eval · all
import { flushAccounting, log, runId, store, totals } from "./context";
import { discover, ingestSaved } from "./clerk";
import { readFiling } from "./reader";
import type { FilingMeta } from "../lib/core/types";

async function slugsFor(arg?: string): Promise<string[]> {
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  if (!arg || arg === "all") return index.map((m) => m.slug);
  return arg.split(",");
}

async function main() {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  const force = rest.includes("--force") || arg === "--force";
  const target = arg?.startsWith("--") ? undefined : arg;
  console.log(`sworn worker ${runId} · ${cmd} ${target ?? ""}`);
  const started = Date.now();
  try {
    switch (cmd) {
      case "ingest":
        await ingestSaved();
        break;
      case "discover":
        console.log(await discover());
        break;
      case "read": {
        for (const slug of await slugsFor(target)) {
          try {
            const f = await readFiling(slug, { force, reguard: rest.includes("--reguard") || arg === "--reguard", reader: process.env.READER === "hand" ? "hand" : "gemini" });
            console.log(slug, f.stats);
          } catch (e) {
            console.error(slug, "read failed:", (e as Error).message);
          }
        }
        break;
      }
      case "examine": {
        const { examineFiling, writeRegister } = await import("./examiner");
        for (const slug of await slugsFor(target)) {
          try {
            await examineFiling(slug);
          } catch (e) {
            console.error(slug, "examine failed:", (e as Error).message);
            await log({ actor: "examiner", action: "run failed; last good ruling kept", reason: "job isolation (one token's failure never stops the fleet)", subject: slug, outputs: (e as Error).message });
          }
        }
        await writeRegister();
        break;
      }
      case "notices": {
        const { fileNotices } = await import("./crier");
        await fileNotices();
        break;
      }
      case "seal": {
        const { sealChanged } = await import("./notary");
        await sealChanged();
        break;
      }
      case "eval": {
        const { runEval } = await import("./eval");
        await runEval();
        break;
      }
      default:
        console.log("usage: npm run worker -- ingest|discover|read|examine|notices|seal|eval [slug|all] [--force]");
    }
  } finally {
    const acct = await flushAccounting({ lastJob: cmd, lastJobMs: Date.now() - started });
    console.log(
      `done in ${((Date.now() - started) / 1000).toFixed(1)} s · Coingecko credits this run ${acct.creditsThisRun} (today ${acct.creditsToday}, month ${acct.creditsMonth}) · cached CG ${totals.cgCached} · RPC ${totals.rpcCalls} (+${totals.rpcCached} cached) · tokens in/out ${totals.inputTokens}/${totals.outputTokens}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
