// The reader: an extractor behind one interface. GeminiReader calls Vertex AI;
// HandReader loads hand-written claim files (used for the eval's ground truth and as
// a fallback when Vertex is unreachable).
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { env } from "../core/env";
import { sha256Hex } from "../core/hash";
import { RESPONSE_SCHEMA, SYSTEM, userPrompt, PROMPT_VERSION } from "./prompt";
import type { ClaimType, ClaimValues } from "../core/types";

export interface RawClaim {
  section: string;
  sub?: string | null;
  quote: string;
  type: ClaimType;
  values: ClaimValues;
  commitment: "state" | "forward";
}

export interface ReadResult {
  claims: RawClaim[];
  model: string;
  promptVersion: string;
  inputTokens?: number;
  outputTokens?: number;
  ms: number;
  responseSha256?: string;
  error?: string;
}

export interface Reader {
  name: string;
  read(input: { slug: string; issuer: string; ticker: string; filedDate: string; answers: string }): Promise<ReadResult>;
}

let tokenCache: { token: string; exp: number } | null = null;

/** Access token: VM metadata server (service account) or local gcloud user login. */
async function accessToken(): Promise<string> {
  if (tokenCache && tokenCache.exp > Date.now()) return tokenCache.token;
  // 1. GCE metadata server (on the VM)
  try {
    const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", {
      headers: { "Metadata-Flavor": "Google" },
      signal: AbortSignal.timeout(800),
    });
    if (r.ok) {
      const j: any = await r.json();
      tokenCache = { token: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
      return j.access_token;
    }
  } catch {}
  // 2. Application default credentials, then the gcloud user login
  for (const cmd of ["gcloud auth application-default print-access-token", "gcloud auth print-access-token"]) {
    try {
      const t = execSync(cmd, { stdio: ["ignore", "pipe", "ignore"], timeout: 30_000 }).toString().trim();
      if (t.length > 20) {
        tokenCache = { token: t, exp: Date.now() + 40 * 60_000 };
        return t;
      }
    } catch {}
  }
  throw new Error("No Google Cloud credentials on this machine (metadata server, ADC and gcloud login all failed).");
}

export class GeminiReader implements Reader {
  name = "gemini";
  constructor(
    private model = env("GEMINI_MODEL", "gemini-3.5-flash"),
    private location = env("VERTEX_LOCATION", "global"),
    private project = env("GCP_PROJECT_ID"),
  ) {}

  async read(input: { slug: string; issuer: string; ticker: string; filedDate: string; answers: string }): Promise<ReadResult> {
    const started = Date.now();
    const host = this.location === "global" ? "aiplatform.googleapis.com" : `${this.location}-aiplatform.googleapis.com`;
    const url = `https://${host}/v1/projects/${this.project}/locations/${this.location}/publishers/google/models/${this.model}:generateContent`;
    const body: any = {
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: "user", parts: [{ text: userPrompt(input.issuer, input.ticker, input.filedDate, input.answers) }] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 32768,
        responseMimeType: "application/json",
        responseSchema: RESPONSE_SCHEMA,
        thinkingConfig: { thinkingLevel: "low" },
      },
    };
    const token = await accessToken();
    let res = await post(url, token, body);
    if (res.status === 400 && /thinking/i.test(res.text)) {
      delete body.generationConfig.thinkingConfig;
      res = await post(url, token, body);
    }
    const ms = Date.now() - started;
    if (res.status !== 200) {
      return { claims: [], model: this.model, promptVersion: PROMPT_VERSION, ms, error: `Vertex AI returned ${res.status}: ${res.text.slice(0, 300)}` };
    }
    const j = JSON.parse(res.text);
    const parts = j.candidates?.[0]?.content?.parts ?? [];
    const text = parts
      .filter((p: any) => !p.thought)
      .map((p: any) => p.text ?? "")
      .join("");
    let claims: RawClaim[] = [];
    let error: string | undefined;
    try {
      claims = JSON.parse(text).claims ?? [];
    } catch (e) {
      error = "The model's answer was not valid JSON (finish reason " + (j.candidates?.[0]?.finishReason ?? "?") + ").";
    }
    return {
      claims,
      model: this.model,
      promptVersion: PROMPT_VERSION,
      inputTokens: j.usageMetadata?.promptTokenCount,
      outputTokens: (j.usageMetadata?.candidatesTokenCount ?? 0) + (j.usageMetadata?.thoughtsTokenCount ?? 0),
      ms,
      responseSha256: sha256Hex(res.text),
      error,
    };
  }
}

async function post(url: string, token: string, body: unknown) {
  const r = await fetch(url, {
    method: "POST",
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(240_000),
  });
  return { status: r.status, text: await r.text() };
}

/** Hand-written claims in fixtures/labels/<slug>.json (the eval's ground truth). */
export class HandReader implements Reader {
  name = "hand";
  constructor(private dir = path.join(process.cwd(), "fixtures", "labels")) {}
  async read(input: { slug: string }): Promise<ReadResult> {
    const p = path.join(this.dir, input.slug + ".json");
    if (!existsSync(p)) return { claims: [], model: "hand", promptVersion: "hand", ms: 0, error: "No hand-written claims for " + input.slug };
    const j = JSON.parse(readFileSync(p, "utf8"));
    return { claims: j.claims, model: "hand", promptVersion: "hand-v1", ms: 0 };
  }
}

/**
 * One schema-constrained Gemini call with no tools (the critic pass uses it). Same model, same
 * credentials and temperature 0 as the reader. Never throws: an error comes back in `error`.
 */
export async function geminiJSON(opts: { system: string; user: string; schema: unknown; maxOutputTokens?: number; model?: string }): Promise<{ json: any; model: string; inputTokens?: number; outputTokens?: number; ms: number; responseSha256?: string; error?: string }> {
  const started = Date.now();
  const model = opts.model ?? env("GEMINI_MODEL", "gemini-3.5-flash");
  const location = env("VERTEX_LOCATION", "global");
  const host = location === "global" ? "aiplatform.googleapis.com" : `${location}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${env("GCP_PROJECT_ID")}/locations/${location}/publishers/google/models/${model}:generateContent`;
  const body: any = {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: [{ role: "user", parts: [{ text: opts.user }] }],
    generationConfig: { temperature: 0, maxOutputTokens: opts.maxOutputTokens ?? 4096, responseMimeType: "application/json", responseSchema: opts.schema, thinkingConfig: { thinkingLevel: "low" } },
  };
  try {
    const token = await accessToken();
    let res = await post(url, token, body);
    if (res.status === 400 && /thinking/i.test(res.text)) {
      delete body.generationConfig.thinkingConfig;
      res = await post(url, token, body);
    }
    const ms = Date.now() - started;
    if (res.status !== 200) return { json: null, model, ms, error: `Vertex AI returned ${res.status}: ${res.text.slice(0, 200)}` };
    const j = JSON.parse(res.text);
    const text = (j.candidates?.[0]?.content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? "").join("");
    let json: any = null;
    let error: string | undefined;
    try {
      json = JSON.parse(text);
    } catch {
      error = "The model's answer was not valid JSON.";
    }
    return { json, model, ms, inputTokens: j.usageMetadata?.promptTokenCount, outputTokens: (j.usageMetadata?.candidatesTokenCount ?? 0) + (j.usageMetadata?.thoughtsTokenCount ?? 0), responseSha256: sha256Hex(res.text), error };
  } catch (e) {
    return { json: null, model, ms: Date.now() - started, error: (e as Error).message.slice(0, 200) };
  }
}
