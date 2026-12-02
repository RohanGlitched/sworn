// One storage interface for the worker and the site. Local JSON files now (data/),
// a GCS implementation later (public bucket + state bucket, SPEC §8.3).
import { promises as fs, existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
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
export function getStore(): Store {
  if (_store) return _store;
  const driver = process.env.STORE_DRIVER || "local";
  if (driver !== "local") {
    // GCS adapter lands in phase 2; fall back loudly rather than silently.
    console.warn("[store] STORE_DRIVER=" + driver + " not implemented yet; using local files.");
  }
  _store = new LocalStore(dataRoot());
  return _store;
}

/** A small synchronous JSON file cache for Coingecko responses (worker only). */
export function fileCache(file: string) {
  let map: Record<string, any> = {};
  if (existsSync(file)) {
    try {
      map = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      map = {};
    }
  }
  let dirty = false;
  return {
    get: (k: string) => map[k],
    set: (k: string, v: any) => {
      map[k] = v;
      dirty = true;
    },
    flush: () => {
      if (!dirty) return;
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(map));
      dirty = false;
    },
  };
}
