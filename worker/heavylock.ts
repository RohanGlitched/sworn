// One heavy job at a time on the shared VM: the daemon's hourly lanes and manual examine runs take
// this lock, so two of them never hold their caches in memory together. A lock whose owner is gone is
// taken over.
import { existsSync, readFileSync, writeFileSync, unlinkSync, mkdirSync, openSync, closeSync } from "node:fs";
import path from "node:path";
import { dataRoot } from "../lib/core/store";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e: any) {
    return e?.code === "EPERM";
  }
};

export async function withHeavyLock<T>(label: string, waitMs: number, fn: () => Promise<T>): Promise<T | "busy"> {
  const file = path.join(dataRoot(), "state", "heavy.lock");
  mkdirSync(path.dirname(file), { recursive: true });
  const t0 = Date.now();
  for (;;) {
    try {
      const fd = openSync(file, "wx");
      writeFileSync(fd, JSON.stringify({ pid: process.pid, label, at: new Date().toISOString() }));
      closeSync(fd);
      break;
    } catch {
      let owner = 0;
      try {
        owner = JSON.parse(readFileSync(file, "utf8")).pid;
      } catch {}
      if (!owner || !alive(owner)) {
        try {
          unlinkSync(file);
        } catch {}
        continue;
      }
      if (Date.now() - t0 >= waitMs) return "busy";
      await sleep(5000);
    }
  }
  const release = () => {
    try {
      if (existsSync(file) && JSON.parse(readFileSync(file, "utf8")).pid === process.pid) unlinkSync(file);
    } catch {}
  };
  process.once("exit", release);
  try {
    return await fn();
  } finally {
    release();
  }
}

/** Take the lock for the rest of this process (it is released when the process exits). */
export async function holdHeavyLock(label: string, waitMs: number): Promise<boolean> {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  let got!: (v: boolean) => void;
  const ok = new Promise<boolean>((r) => (got = r));
  void withHeavyLock(label, waitMs, async () => {
    got(true);
    await held;
  }).then((r) => {
    if (r === "busy") got(false);
  });
  const r = await ok;
  void release; // never released early: the process exit handler frees the lock
  return r;
}
