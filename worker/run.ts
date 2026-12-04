// Worker entry: `npm run worker -- <command> [slug|all] [--force]`
// Commands: ingest · discover · read · examine · notices · seal · eval · all
import { flushAccounting, log, runId, store, totals } from "./context";
import { discover, ingestDemo, ingestSaved } from "./clerk";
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
      case "demo-ingest": {
        await ingestDemo();
        const { readFiling } = await import("./reader");
        const f = await readFiling("sworn-demo", { force: true, reader: "hand" });
        console.log("sworn-demo", f.stats);
        const { examineFiling } = await import("./examiner");
        await examineFiling("sworn-demo", { fresh: true });
        break;
      }
      case "demo-stage": {
        // Measure: N staged breaches with cures, on the watcher, on this machine's clock.
        const n = Number(target ?? 1);
        const cure = Number((rest.find((x) => x.startsWith("--cure-ms=")) ?? "--cure-ms=20000").split("=")[1]);
        const { demoToken, stageAndCure, reactToChange } = await import("./demo");
        const { AccountWatcher } = await import("./watcher");
        const tok = await demoToken();
        if (!tok) throw new Error("no demo token");
        const w = new AccountWatcher(tok.wallets.team.tokenAccount, (src) => void reactToChange(src, "trigger: watcher (team token account changed, CLI latency bench)"));
        await w.start();
        for (let i = 0; i < n; i++) {
          const r = await stageAndCure({ trigger: `trigger: manual (CLI latency bench ${i + 1}/${n})`, bench: { cureAfterMs: cure } });
          console.log(r.id, r.verdict, r.noticeId, r.ms, r.cureVerdict, r.error ?? "");
        }
        await w.stop();
        break;
      }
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
        {
          const { holdHeavyLock } = await import("./heavylock");
          if (!(await holdHeavyLock("examine " + (target ?? "all"), 15 * 60_000))) {
            console.log("another heavy run (hourly lane or examine) is still going on this machine; not starting");
            break;
          }
        }
        // Staged, then sealed and published together (pass --no-seal to leave them staged).
        const { examineFiling, writeRegister } = await import("./examiner");
        for (const slug of await slugsFor(target)) {
          try {
            await examineFiling(slug, { stage: true });
          } catch (e) {
            console.error(slug, "examine failed:", (e as Error).message);
            await log({ actor: "examiner", action: "run failed; last good ruling kept", reason: "job isolation (one token's failure never stops the fleet)", subject: slug, outputs: (e as Error).message });
          }
        }
        if (!rest.includes("--no-seal") && arg !== "--no-seal") {
          const { sealChanged } = await import("./notary");
          await sealChanged();
        }
        await writeRegister();
        const { regateAll } = await import("./publish");
        const g = await regateAll();
        if (g.rewritten) await writeRegister();
        break;
      }
      case "hourly": {
        {
          const { holdHeavyLock } = await import("./heavylock");
          if (!(await holdHeavyLock("hourly " + (process.argv.find((a) => a.startsWith("--lane=")) ?? "all"), 10 * 60_000))) {
            console.log("another heavy run is still going on this machine; this lane is skipped (its filings go first next run)");
            break;
          }
        }
        // The daemon runs this in child processes (--lane=light, --lane=heavy, --lane=seal) so the
        // demonstration and the watcher never wait on it; with no lane it runs all three.
        const { hourlyRun } = await import("./hourly");
        const lane = ((process.argv.find((a) => a.startsWith("--lane=")) ?? "--lane=all").split("=")[1] || "all") as "all" | "light" | "heavy" | "seal";
        const r = await hourlyRun(target ? target.split(",") : undefined, undefined, lane);
        // Only the last phase writes the result the daemon reads into its heartbeat (lastHourly).
        if (lane === "all" || lane === "seal") {
          await store.writeJSON("state", "daemon/last-hourly.json", {
            startedAt: process.env.SWORN_RUN_STARTED || new Date(started).toISOString(),
            at: new Date().toISOString(),
            ms: Date.now() - Date.parse(process.env.SWORN_RUN_STARTED || new Date(started).toISOString()),
            filings: r.filings,
            reruled: r.filings,
            skipped: r.acc.skipped.length,
            carried: r.acc.carried.length,
            sealId: r.sealId,
            noticesAdded: r.noticesAdded,
            withheld: r.withheld,
            credits: r.acc.credits,
          });
        }
        break;
      }
      case "notices": {
        const { fileNotices } = await import("./crier");
        await fileNotices();
        await fileNotices({ demo: true });
        break;
      }
      case "rehash": {
        const { rehashAll } = await import("./publish");
        console.log(`${await rehashAll()} ruling hashes moved to version 3 (public claim ids)`);
        break;
      }
      case "regate": {
        const { regateAll } = await import("./publish");
        const g = await regateAll();
        console.log(`${g.withheld} held claims, ${g.rewritten} public files rewritten`);
        const { writeRegister } = await import("./examiner");
        await writeRegister();
        break;
      }
      case "seal": {
        const { sealChanged, sealNotices } = await import("./notary");
        await sealChanged();
        const { writeRegister } = await import("./examiner");
        await writeRegister();
        await sealNotices();
        await sealNotices({ demo: true });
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
    const acct = await flushAccounting({ lastJob: cmd, lastJobMs: Date.now() - started, lastTrigger: process.env.SWORN_TRIGGER || "trigger: manual (CLI)" });
    console.log(
      `done in ${((Date.now() - started) / 1000).toFixed(1)} s · Coingecko credits this run ${acct.creditsThisRun} (today ${acct.creditsToday}, month ${acct.creditsMonth}) · cached CG ${totals.cgCached} · RPC ${totals.rpcCalls} (+${totals.rpcCached} cached) · tokens in/out ${totals.inputTokens}/${totals.outputTokens}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
