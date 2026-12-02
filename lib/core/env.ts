import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

let loaded = false;

/** Load .env.local into process.env for worker scripts (Next.js does this itself). */
export function loadEnv(root = process.cwd()): void {
  if (loaded) return;
  loaded = true;
  for (const name of [".env.local", ".env"]) {
    const p = path.join(root, name);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const [, k, raw] = m;
      if (process.env[k] !== undefined && process.env[k] !== "") continue;
      process.env[k] = raw.replace(/^["']|["']$/g, "");
    }
  }
}

export function env(name: string, fallback = ""): string {
  const v = process.env[name];
  return v === undefined || v === "" ? fallback : v;
}

export const SOLANA_RPC = () => env("SOLANA_RPC_URL", "https://api.mainnet-beta.solana.com");
export const CG_BASE = () => env("COINGECKO_BASE", "https://pro-api.coingecko.com/api/v3");
