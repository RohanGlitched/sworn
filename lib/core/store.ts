// One storage interface for the worker and the site: local JSON files (data/), or Google
// Cloud Storage (lib/core/gcs.ts, keyless) with the committed files as the read fallback.
import { promises as fs, existsSync, readFileSync, writeFileSync, mkdirSync, statSync, renameSync } from "node:fs";
import path from "node:path";

export type Area = "public" | "state";

export interface Store {
  readJSON<T = unknown>(area: Area, key: string): Promise<T | null>;
  writeJSON(area: Area, key: string, value: unknown): Promise<void>;
  readText(area: Area, key: string): Promise<string | null>;
  writeText(area: Area, key: string, value: string): Promise<void>;
  appendLine(area: Area, key: string, line: string): Promise<void>;
  list(area: Area, prefix: string): Promise<string[]>;
}

export class LocalStore implements Store {
  constructor(private root: string) {}
  private p(area: Area, key: string) {
    const safe = key.replace(/\.\.+/g, ".").replace(/^\/+/, "");
    return path.join(this.root, area, safe);
  }
  async readText(area: Area, key: string) {
    try {
      return await fs.readFile(this.p(area, key), "utf8");
    } catch {
      return null;
    }
  }
  async readJSON<T>(area: Area, key: string): Promise<T | null> {
    const t = await this.readText(area, key);
    if (t === null) return null;
    try {
      return JSON.parse(t) as T;
    } catch {
      return null;
    }
  }
  async writeText(area: Area, key: string, value: string) {
    const file = this.p(area, key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    // write-then-rename so a reader never sees a half-written file
    const tmp = file + ".tmp-" + process.pid;
    await fs.writeFile(tmp, value, "utf8");
    await fs.rename(tmp, file);
  }
  async writeJSON(area: Area, key: string, value: unknown) {
    await this.writeText(area, key, JSON.stringify(value, null, 1) + "\n");
  }
  async appendLine(area: Area, key: string, line: string) {
    const file = this.p(area, key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.appendFile(file, line.replace(/\n/g, " ") + "\n", "utf8");
  }
  async list(area: Area, prefix: string) {
    const dir = this.p(area, prefix);
    try {
      const out: string[] = [];
      const walk = async (d: string, rel: string) => {
        for (const e of await fs.readdir(d, { withFileTypes: true })) {
          const r = rel ? rel + "/" + e.name : e.name;
          if (e.isDirectory()) await walk(path.join(d, e.name), r);
          else if (!e.name.includes(".tmp-")) out.push((prefix ? prefix.replace(/\/$/, "") + "/" : "") + r);
        }
      };
      await walk(dir, "");
      return out.sort();
    } catch {
      return [];
    }
  }
}

export function dataRoot(): string {
  return process.env.SWORN_DATA_DIR || path.join(process.cwd(), "data");
}

let _store: Store | null = null;
/** STORE_DRIVER=gcs with GCS_BUCKET: GCS first, committed files as the read fallback. Else local files. */
export function getStore(): Store {
  if (_store) return _store;
  const driver = process.env.STORE_DRIVER || "local";
  const bucket = process.env.GCS_BUCKET || process.env.GCS_PUBLIC_BUCKET;
  if (driver === "gcs" && bucket) {
    // required lazily so the web bundle doesn't pull child_process into client code paths
    const { GcsStore, FallbackStore } = require("./gcs") as typeof import("./gcs");
    _store = new FallbackStore(new GcsStore(bucket, { cacheMs: Number(process.env.STORE_CACHE_MS || (process.env.VERCEL ? 15000 : 0)) }), new LocalStore(dataRoot()));
    return _store;
  }
  if (driver !== "local") console.warn("[store] STORE_DRIVER=" + driver + " needs GCS_BUCKET; using local files.");
  _store = new LocalStore(dataRoot());
  return _store;
}

let _fresh: Store | null = null;
/** Same store, no read cache (the demo's live status). */
export function freshStore(): Store {
  if (_fresh) return _fresh;
  const bucket = process.env.GCS_BUCKET || process.env.GCS_PUBLIC_BUCKET;
  if ((process.env.STORE_DRIVER || "local") === "gcs" && bucket) {
    const { GcsStore, FallbackStore } = require("./gcs") as typeof import("./gcs");
    _fresh = new FallbackStore(new GcsStore(bucket, { cacheMs: 0 }), new LocalStore(dataRoot()));
  } else _fresh = getStore();
  return _fresh;
}

/** Can this deployment write (GCS), or is it serving read-only committed files? */
export const canWrite = () => (process.env.STORE_DRIVER || "local") === "gcs" || !process.env.VERCEL;

/** Replace the store (tests, and the sync script that copies local files to GCS). */
export function setStore(s: Store | null) {
  _store = s;
}

/** A small synchronous JSON file cache for Coingecko responses (worker only). */
export function fileCache(file: string) {
  let map: Record<string, any> = {};
  const readDisk = (): Record<string, any> | null => {
    try {
      return JSON.parse(readFileSync(file, "utf8"));
    } catch {
      return null;
    }
  };
  const mtime = () => {
    try {
      return statSync(file).mtimeMs;
    } catch {
      return 0;
    }
  };
  let seenAt = 0;
  if (existsSync(file)) {
    map = readDisk() ?? {};
    seenAt = mtime();
  }
  let dirty = false;
  return {
    get: (k: string) => map[k],
    set: (k: string, v: any) => {
      map[k] = v;
      dirty = true;
    },
    /**
     * Written whole, but never over another process's work: if the file changed on disk since this
     * process last read or wrote it (the daemon and its hourly child share these caches), the entries
     * only the disk has are merged in first. Replaced atomically, so a reader never sees half a file.
     */
    flush: () => {
      if (!dirty) return;
      mkdirSync(path.dirname(file), { recursive: true });
      if (existsSync(file) && mtime() !== seenAt) {
        const disk = readDisk();
        if (disk) for (const k of Object.keys(disk)) if (!(k in map)) map[k] = disk[k];
      }
      const tmp = file + "." + process.pid + ".tmp";
      writeFileSync(tmp, JSON.stringify(map));
      renameSync(tmp, file);
      seenAt = mtime();
      dirty = false;
    },
  };
}
