// The site's view of the store: every read of the public area comes back with internal claim ids replaced by their public
// ids (lib/core/pubids.ts), so no page, API route, feed or MCP answer can carry "<slug>-c<number>". Writes and the state
// area pass through. The salt lives in state/public-id-salt.json (private; created once).
import { DEMO_SLUG } from "./demo";
import { makePublicIds, newPublicIdSalt, setDemoPublicIds, setPublicIds, type PublicIds } from "./pubids";
import type { Area, Store } from "./store";

export async function loadPublicIds(raw: Store, create: boolean): Promise<PublicIds> {
  let salt = (await raw.readJSON<{ salt: string }>("state", "public-id-salt.json").catch(() => null))?.salt;
  if (!salt) {
    salt = process.env.PUBLIC_ID_SALT || newPublicIdSalt();
    if (create) await raw.writeJSON("state", "public-id-salt.json", { salt });
  }
  const index = (await raw.readJSON<{ slug: string; demo?: boolean }[]>("public", "filings/index.json").catch(() => null)) ?? [];
  const p = makePublicIds(salt, index.filter((m) => !m.demo).map((m) => m.slug));
  setPublicIds(p);
  // the demonstration filing is not in the index; its slug is fixed
  setDemoPublicIds(makePublicIds(salt, [DEMO_SLUG, ...index.filter((m) => m.demo).map((m) => m.slug)]));
  return p;
}

export class PublicIdStore implements Store {
  private cur: { at: number; p: Promise<PublicIds> } | null = null;
  constructor(private raw: Store, private ttlMs = 60_000) {}
  private ids(): Promise<PublicIds> {
    if (!this.cur || Date.now() - this.cur.at > this.ttlMs) this.cur = { at: Date.now(), p: loadPublicIds(this.raw, false) };
    return this.cur.p;
  }
  async readJSON<T = unknown>(area: Area, key: string): Promise<T | null> {
    const v = await this.raw.readJSON<T>(area, key);
    return area === "public" && v !== null ? (await this.ids()).publicize(v) : v;
  }
  async readText(area: Area, key: string): Promise<string | null> {
    const t = await this.raw.readText(area, key);
    return area === "public" && t !== null ? (await this.ids()).publicize(t) : t;
  }
  writeJSON(area: Area, key: string, value: unknown) {
    return this.raw.writeJSON(area, key, value);
  }
  writeText(area: Area, key: string, value: string) {
    return this.raw.writeText(area, key, value);
  }
  appendLine(area: Area, key: string, line: string) {
    return this.raw.appendLine(area, key, line);
  }
  list(area: Area, prefix: string) {
    return this.raw.list(area, prefix);
  }
}
