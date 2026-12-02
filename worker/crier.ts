// crier: files a notice for every ruling that needs an answer or records a change.
// Copy comes from a fixed template (code, not model). Real-issuer notices start as
// "pending" and are published only after a hand check (SPEC §3.8).
import { short } from "../lib/core/rpc";
import { fmtDate } from "../lib/core/numbers";
import type { FilingMeta, Notice, RulingSet } from "../lib/core/types";
import { log, store } from "./context";

const KIND: Record<string, Notice["kind"] | undefined> = { differs: "differs", breached: "breached", doesnt_add_up: "doesnt_add_up", changed: "changed" };

function ascii(s: string) {
  return s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/§/g, "s.")
    .replace(/[^\x20-\x7E]/g, "");
}

export function xText(n: Omit<Notice, "xText">, siteUrl: string): string {
  const tail = n.kind === "changed" ? "Recorded for the register." : "Explanation requested.";
  const base = `Sworn notice ${n.id}. ${n.issuer} TTF filing, s.${n.section}. It says: ${n.said} The chain shows: ${n.shows} ${tail}`;
  const link = ` ${siteUrl}/notices/${n.id} @coingecko_api @superteam`;
  let body = ascii(base);
  const max = 270 - ascii(link).length;
  if (body.length > max) body = body.slice(0, max - 3).replace(/\s+\S*$/, "") + "...";
  return body + ascii(link);
}

export async function fileNotices(siteUrl = process.env.SITE_URL || "https://sworn.example") {
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  const existing = (await store.readJSON<Notice[]>("public", "notices.json")) ?? [];
  const byKey = new Map(existing.map((n) => [n.claimId + "|" + n.kind, n]));
  let seq = existing.reduce((m, n) => Math.max(m, Number(n.id.slice(2))), 0);
  const out: Notice[] = [...existing];
  let added = 0;
  for (const meta of index) {
    const set = await store.readJSON<RulingSet>("public", `rulings/${meta.filingId}.json`);
    if (!set) continue;
    const claims = await store.readJSON<any>("public", `claims/${meta.filingId}.json`);
    for (const r of set.rulings) {
      const kind = KIND[r.verdict];
      if (!kind) continue;
      const key = r.claimId + "|" + kind;
      if (byKey.has(key)) continue;
      const claim = claims?.kept.find((c: any) => c.id === r.claimId);
      const id = "N-" + String(++seq).padStart(4, "0");
      const said = shortSaid(claim, meta);
      const base: Omit<Notice, "xText"> = {
        id,
        kind,
        filingId: meta.filingId,
        slug: meta.slug,
        issuer: meta.issuer,
        ticker: meta.ticker,
        claimId: r.claimId,
        section: claim?.section ?? "",
        said,
        shows: r.shows,
        rule: r.rule,
        createdAt: new Date().toISOString(),
        rulingHash: r.rulingHash ?? "",
        review: "pending",
        demo: !!meta.demo,
        seal: null,
      };
      const n: Notice = { ...base, xText: xText(base, siteUrl) };
      out.push(n);
      byKey.set(key, n);
      added++;
      await log({ actor: "crier", action: `filed notice ${id}`, reason: `${r.rule} ruled ${r.verdict.replace(/_/g, " ")}; notices are filed for Differs, Breached, Doesn't add up and Changed since filing`, subject: r.claimId, outputs: "awaiting hand check before publication" });
    }
  }
  out.sort((a, b) => (a.id < b.id ? 1 : -1));
  await store.writeJSON("public", "notices.json", out);
  if (!added) await log({ actor: "crier", action: "no new notices", reason: "no ruling moved into a notice verdict" });
  return out;
}

function shortSaid(claim: any, meta: FilingMeta): string {
  if (!claim) return "";
  const v = claim.values ?? {};
  if (claim.type === "declared_wallet") return `${short(v.address, 4)} is the ${v.role ?? "declared wallet"} (filing of ${fmtDate(meta.filedDate)}).`;
  const q: string = claim.quote;
  return q.length > 160 ? q.slice(0, 157).replace(/\s+\S*$/, "") + "..." : q;
}
