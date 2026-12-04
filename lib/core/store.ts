// One storage interface for the worker and the site: local JSON files (data/), or Google
// Cloud Storage (lib/core/gcs.ts, keyless) with the committed files as the read fallback.
import { promises as fs, existsSync, readFileSync, writeFileSync, mkdirSync, statSync, renameSync, readdirSync, unlinkSync } from "node:fs";
import { createHash } from "node:crypto";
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

let _raw: Store | null = null;
let _store: Store | null = null;
/** The site (Vercel, or SWORN_PUBLIC_IDS=1) reads the public area with internal claim ids replaced by public ones. */
const publicView = () => !!process.env.VERCEL || process.env.SWORN_PUBLIC_IDS === "1";
/** The store with internal ids, for the worker and for the site's own private reads. */
export function getRawStore(): Store {
  if (!_raw) {
    const s = getStore();
    _raw = (s as any).raw ?? s;
  }
  return _raw!;
}
/** STORE_DRIVER=gcs with GCS_BUCKET: GCS first, committed files as the read fallback. Else local files. */
export function getStore(): Store {
  if (_store) return _store;
  _store = wrap(build());
  return _store;
}
function wrap(s: Store): Store {
  if (!publicView()) return s;
  const { PublicIdStore } = require("./pubstore") as typeof import("./pubstore");
  return new PublicIdStore(s);
}
function build(): Store {
  const driver = process.env.STORE_DRIVER || "local";
  const bucket = process.env.GCS_BUCKET || process.env.GCS_PUBLIC_BUCKET;
  if (driver === "gcs" && bucket) {
    // required lazily so the web bundle doesn't pull child_process into client code paths
    const { GcsStore, FallbackStore } = require("./gcs") as typeof import("./gcs");
    return new FallbackStore(new GcsStore(bucket, { cacheMs: Number(process.env.STORE_CACHE_MS || (process.env.VERCEL ? 15000 : 0)) }), new LocalStore(dataRoot()));
  }
  if (driver !== "local") console.warn("[store] STORE_DRIVER=" + driver + " needs GCS_BUCKET; using local files.");
  return new LocalStore(dataRoot());
}

let _fresh: Store | null = null;
/** Same store, no read cache (the demo's live status). */
export function freshStore(): Store {
  if (_fresh) return _fresh;
  const bucket = process.env.GCS_BUCKET || process.env.GCS_PUBLIC_BUCKET;
  if ((process.env.STORE_DRIVER || "local") === "gcs" && bucket) {
    const { GcsStore, FallbackStore } = require("./gcs") as typeof import("./gcs");
    _fresh = wrap(new FallbackStore(new GcsStore(bucket, { cacheMs: 0 }), new LocalStore(dataRoot())));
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


/**
 * A disk cache split into 256 small files by a hash of the key, loaded lazily (at most `maxLoaded` in
 * memory), flushed per file and capped in total size (oldest files go first). It replaces one big JSON
 * file that every process had to load whole. Same get/set/flush interface as fileCache.
 */
export function shardCache(dir: string, opts: { maxLoaded?: number; maxBytes?: number } = {}) {
  const maxLoaded = opts.maxLoaded ?? 12;
  const maxBytes = opts.maxBytes ?? 400 * 1024 * 1024;
  const shardOf = (k: string) => createHash("sha1").update(k).digest("hex").slice(0, 2);
  const fileOf = (id: string) => path.join(dir, id + ".json");
  type Shard = { map: Record<string, any>; dirty: boolean; seenAt: number };
  const loaded = new Map<string, Shard>(); // insertion order = least recently used first
  const mt = (f: string) => {
    try {
      return statSync(f).mtimeMs;
    } catch {
      return 0;
    }
  };
  const readDisk = (id: string): Record<string, any> | null => {
    try {
      return JSON.parse(readFileSync(fileOf(id), "utf8"));
    } catch {
      return null;
    }
  };
  const write = (id: string, sh: Shard) => {
    mkdirSync(dir, { recursive: true });
    const f = fileOf(id);
    if (existsSync(f) && mt(f) !== sh.seenAt) {
      const disk = readDisk(id); // another process wrote it: keep what only the disk has
      if (disk) for (const k of Object.keys(disk)) if (!(k in sh.map)) sh.map[k] = disk[k];
    }
    const tmp = f + "." + process.pid + ".tmp";
    writeFileSync(tmp, JSON.stringify(sh.map));
    renameSync(tmp, f);
    sh.seenAt = mt(f);
    sh.dirty = false;
  };
  const shard = (id: string): Shard => {
    let sh = loaded.get(id);
    if (sh) {
      loaded.delete(id);
      loaded.set(id, sh);
      return sh;
    }
    sh = { map: readDisk(id) ?? {}, dirty: false, seenAt: mt(fileOf(id)) };
    loaded.set(id, sh);
    while (loaded.size > maxLoaded) {
      const [oid, osh] = loaded.entries().next().value as [string, Shard];
      loaded.delete(oid);
      if (osh.dirty) {
        try {
          write(oid, osh);
        } catch {}
      }
    }
    return sh;
  };
  const trim = () => {
    try {
      const files = readdirSync(dir).filter((n) => n.endsWith(".json")).map((n) => ({ n, size: statSync(path.join(dir, n)).size, t: statSync(path.join(dir, n)).mtimeMs }));
      let total = files.reduce((a, f) => a + f.size, 0);
      for (const f of files.sort((a, b) => a.t - b.t)) {
        if (total <= maxBytes) break;
        unlinkSync(path.join(dir, f.n));
        loaded.delete(f.n.slice(0, -5));
        total -= f.size;
      }
    } catch {}
  };
  return {
    get: (k: string) => shard(shardOf(k)).map[k],
    set: (k: string, v: any) => {
      const sh = shard(shardOf(k));
      sh.map[k] = v;
      sh.dirty = true;
    },
    flush: () => {
      for (const [id, sh] of loaded) if (sh.dirty) write(id, sh);
      trim();
    },
  };
}

/** One-time split of an old single-file cache into shards (run with the worker stopped). */
export function splitIntoShards(oldFile: string, dir: string): number {
  if (!existsSync(oldFile)) return 0;
  const all = JSON.parse(readFileSync(oldFile, "utf8")) as Record<string, any>;
  const sc = shardCache(dir, { maxLoaded: 300 });
  let n = 0;
  for (const k of Object.keys(all)) {
    sc.set(k, all[k]);
    n++;
  }
  sc.flush();
  renameSync(oldFile, oldFile + ".old");
  return n;
}
