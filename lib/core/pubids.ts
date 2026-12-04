// Public claim ids. A claim's internal id is "<slug>-c<number>": the number is its place in the filing, so a missing number
// in a public list names a claim held for hand-check. Everything public uses slug + 6 hex of HMAC(salt, internal id)
// instead: stable, and no order, no gaps. The salt is private (the state area, state/public-id-salt.json).
// Internal ids stay in the worker's state and in the bucket's private copies; the site rewrites them on the way out
// (lib/core/pubstore.ts) and the worker hashes a ruling over its public form (hash.ts, version 3), so what a page serves
// is exactly what the seal commits to.
import { createHmac, randomBytes } from "node:crypto";

export interface PublicIds {
  /** "withheld-claim" -> "jito-3fa1b2". Anything that is not an internal id of a known filing is returned unchanged. */
  pub(id: string): string;
  /** Rewrite every internal claim id in a string, array or object (keys too). Idempotent. */
  publicize<T>(value: T): T;
  isInternal(id: string): boolean;
}

export const newPublicIdSalt = () => randomBytes(32).toString("hex");

const TOKEN = /(?<![A-Za-z0-9-])((?:[a-z0-9]+-)*?[a-z0-9]+)-c(\d+)(?![A-Za-z0-9-])/g;

export function makePublicIds(salt: string, slugs: Iterable<string>): PublicIds {
  const known = new Set(slugs);
  const cache = new Map<string, string>();
  const pub = (id: string): string => {
    const m = /^((?:[a-z0-9]+-)*?[a-z0-9]+)-c(\d+)$/.exec(id);
    if (!m || !known.has(m[1])) return id;
    let v = cache.get(id);
    if (!v) {
      for (let n = 0; ; n++) {
        const hex = createHmac("sha256", salt).update(n ? `${id}#${n}` : id).digest("hex").slice(0, 6);
        if (!/^c\d+$/.test(hex)) {
          v = `${m[1]}-${hex}`;
          break;
        }
      }
      cache.set(id, v);
    }
    return v;
  };
  const str = (s: string) => (s.includes("-c") ? s.replace(TOKEN, (all, slug, num) => (known.has(slug) ? pub(`${slug}-c${num}`) : all)) : s);
  const walk = (v: any): any =>
    typeof v === "string" ? str(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [str(k), walk(x)])) : v;
  return { pub, publicize: walk, isInternal: (id) => pub(id) !== id };
}

/** The ids this process uses to hash rulings: set once the salt and the filing list are loaded (worker and site). */
let current: PublicIds | null = null;
export const setPublicIds = (p: PublicIds | null) => {
  current = p;
};
export const getPublicIds = () => current;

/**
 * Display ids for the demonstration filing (outside the register). Its rulings, notices and seals keep their stored ids,
 * because the demonstration's memos and ruling hashes commit to them; text that is only shown (the agent log) uses this
 * public form so no page prints a "<slug>-c<number>" id.
 */
let demo: PublicIds | null = null;
export const setDemoPublicIds = (p: PublicIds | null) => {
  demo = p;
};
export const getDemoPublicIds = () => demo;
