// Google Cloud Storage behind the Store interface, with no keys anywhere:
//  - on the worker VM: the metadata server's token for the VM's service account;
//  - on Vercel: the function's OIDC token exchanged at Google's STS (workload identity
//    federation, GCS_WIF_AUDIENCE), the pattern Sworn's sibling apps use;
//  - on a laptop: the gcloud user login (`gcloud auth print-access-token`).
// One bucket (GCS_BUCKET) holds both areas as prefixes: public/… and state/….
// Writes can demand a generation (ifGenerationMatch) so two writers never overwrite each
// other; appendLine is a read-modify-write retried on a generation conflict.
import { execSync } from "node:child_process";
import type { Area, Store } from "./store";

let token: { value: string; exp: number } | null = null;

async function vercelOidcToken(): Promise<string | null> {
  try {
    const mod = (await import("@vercel/oidc").catch(() => null)) as { getVercelOidcToken?: () => Promise<string> } | null;
    if (mod?.getVercelOidcToken) return await mod.getVercelOidcToken();
  } catch {}
  return process.env.VERCEL_OIDC_TOKEN || null;
}

async function accessToken(): Promise<string> {
  if (token && token.exp - 120 > Date.now() / 1000) return token.value;
  // 1. VM metadata server
  if (!process.env.VERCEL) {
    try {
      const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", { headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(800) });
      if (r.ok) {
        const j: any = await r.json();
        token = { value: j.access_token, exp: Date.now() / 1000 + j.expires_in };
        return token.value;
      }
    } catch {}
  }
  // 2. Vercel OIDC → STS (workload identity federation)
  const aud = process.env.GCS_WIF_AUDIENCE;
  const oidc = aud ? await vercelOidcToken() : null;
  if (aud && oidc) {
    const r = await fetch("https://sts.googleapis.com/v1/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        grantType: "urn:ietf:params:oauth:grant-type:token-exchange",
        audience: aud,
        scope: "https://www.googleapis.com/auth/devstorage.read_write",
        requestedTokenType: "urn:ietf:params:oauth:token-type:access_token",
        subjectTokenType: "urn:ietf:params:oauth:token-type:jwt",
        subjectToken: oidc,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error(`GCS federation: HTTP ${r.status}`);
    const j: any = await r.json();
    token = { value: j.access_token, exp: Date.now() / 1000 + j.expires_in };
    return token.value;
  }
  // 3. local gcloud login
  for (const cmd of ["gcloud auth print-access-token", "gcloud auth application-default print-access-token"]) {
    try {
      const t = execSync(cmd, { stdio: ["ignore", "pipe", "ignore"], timeout: 30_000 }).toString().trim();
      if (t.length > 20) {
        token = { value: t, exp: Date.now() / 1000 + 40 * 60 };
        return t;
      }
    } catch {}
  }
  throw new Error("No Google Cloud credentials (metadata server, workload identity and gcloud all unavailable).");
}

export class GcsStore implements Store {
  private base: string;
  private upload: string;
  private cache = new Map<string, { at: number; text: string | null; gen?: string }>();
  private queue = new Map<string, Promise<void>>();
  constructor(
    private bucket: string,
    private opts: { cacheMs?: number } = {},
  ) {
    this.base = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o`;
    this.upload = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(bucket)}/o`;
  }
  private name(area: Area, key: string) {
    return `${area}/${key.replace(/\.\.+/g, ".").replace(/^\/+/, "")}`;
  }
  private async auth() {
    return { authorization: `Bearer ${await accessToken()}` };
  }

  /** Text and generation, or null when missing. */
  // No `cache: "no-store"` on reads: in Next it would turn every page that reads the store into a
  // per-request render. Plain fetch is not cached either, so ISR pages re-read on each revalidation.
  async readWithGen(area: Area, key: string): Promise<{ text: string; gen: string } | null> {
    const n = this.name(area, key);
    const ttl = this.opts.cacheMs ?? 0;
    const c = this.cache.get(n);
    if (ttl && c && Date.now() - c.at < ttl) return c.text === null ? null : { text: c.text, gen: c.gen ?? "0" };
    const r = await fetch(`${this.base}/${encodeURIComponent(n)}?alt=media`, { headers: await this.auth(), signal: AbortSignal.timeout(15_000) });
    if (r.status === 404) {
      if (ttl) this.cache.set(n, { at: Date.now(), text: null });
      return null;
    }
    if (!r.ok) throw new Error(`GCS read ${n}: HTTP ${r.status}`);
    const text = await r.text();
    const gen = r.headers.get("x-goog-generation") ?? "0";
    if (ttl) this.cache.set(n, { at: Date.now(), text, gen });
    return { text, gen };
  }

  async readText(area: Area, key: string) {
    return (await this.readWithGen(area, key))?.text ?? null;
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

  /** Write; with `ifGen`, only if the object is still at that generation ("0" = must not exist). */
  async writeText(area: Area, key: string, value: string, ifGen?: string) {
    const n = this.name(area, key);
    const q = new URLSearchParams({ uploadType: "media", name: n });
    if (ifGen !== undefined) q.set("ifGenerationMatch", ifGen);
    const type = key.endsWith(".json") ? "application/json" : key.endsWith(".jsonl") ? "application/x-ndjson" : "text/plain; charset=utf-8";
    const r = await fetch(`${this.upload}?${q}`, { method: "POST", headers: { ...(await this.auth()), "content-type": type, "cache-control": "no-store" }, body: value, signal: AbortSignal.timeout(20_000) });
    if (r.status === 412) throw new PreconditionFailed(n);
    if (!r.ok) throw new Error(`GCS write ${n}: HTTP ${r.status}`);
    this.cache.delete(n);
  }
  async writeJSON(area: Area, key: string, value: unknown) {
    await this.writeText(area, key, JSON.stringify(value, null, 1) + "\n");
  }

  /** Append one line (read, append, write with the read generation; retried on conflict). */
  async appendLine(area: Area, key: string, line: string) {
    const n = this.name(area, key);
    const prev = this.queue.get(n) ?? Promise.resolve();
    const next = prev.then(async () => {
      for (let i = 0; i < 6; i++) {
        this.cache.delete(n);
        const cur = await this.readWithGen(area, key);
        try {
          await this.writeText(area, key, (cur?.text ?? "") + line.replace(/\n/g, " ") + "\n", cur?.gen ?? "0");
          return;
        } catch (e) {
          if (!(e instanceof PreconditionFailed)) throw e;
          await new Promise((r) => setTimeout(r, 100 * 2 ** i + Math.random() * 100));
        }
      }
      throw new Error("GCS append " + n + ": too many conflicts");
    });
    this.queue.set(n, next.catch(() => {}));
    return next;
  }

  async list(area: Area, prefix: string) {
    const p = this.name(area, prefix);
    const out: string[] = [];
    let pageToken: string | undefined;
    do {
      const q = new URLSearchParams({ prefix: p, maxResults: "1000", fields: "items(name),nextPageToken" });
      if (pageToken) q.set("pageToken", pageToken);
      const r = await fetch(`${this.base}?${q}`, { headers: await this.auth(), signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`GCS list ${p}: HTTP ${r.status}`);
      const j: any = await r.json();
      out.push(...(j.items ?? []).map((i: any) => String(i.name).slice(area.length + 1)));
      pageToken = j.nextPageToken;
    } while (pageToken);
    return out.filter((k) => !k.includes(".tmp-")).sort();
  }
}

export class PreconditionFailed extends Error {
  constructor(name: string) {
    super(`GCS write ${name}: the object changed since it was read`);
  }
}

/**
 * Reads from GCS and falls back to the committed local files when GCS can't be reached
 * (no credentials, outage, or an object the bucket doesn't have yet). Writes go to GCS.
 */
export class FallbackStore implements Store {
  constructor(
    private primary: GcsStore,
    private local: Store,
  ) {}
  private warned = false;
  private async tryRead<T>(fn: (s: Store) => Promise<T | null>): Promise<T | null> {
    try {
      const v = await fn(this.primary);
      if (v !== null) return v;
    } catch (e) {
      if (!this.warned) {
        this.warned = true;
        console.warn("[store] GCS unavailable, reading committed files:", (e as Error).message);
      }
    }
    return fn(this.local);
  }
  readJSON<T>(area: Area, key: string) {
    return this.tryRead((s) => s.readJSON<T>(area, key));
  }
  readText(area: Area, key: string) {
    return this.tryRead((s) => s.readText(area, key));
  }
  writeJSON(area: Area, key: string, value: unknown) {
    return this.primary.writeJSON(area, key, value);
  }
  writeText(area: Area, key: string, value: string) {
    return this.primary.writeText(area, key, value);
  }
  appendLine(area: Area, key: string, line: string) {
    return this.primary.appendLine(area, key, line);
  }
  async list(area: Area, prefix: string) {
    try {
      const l = await this.primary.list(area, prefix);
      if (l.length) return l;
    } catch {}
    return this.local.list(area, prefix);
  }
}
