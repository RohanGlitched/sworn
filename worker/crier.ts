// crier: files a notice for every ruling that needs an answer. Copy comes from a fixed
// template built from fields (code, not model). Notices about real issuers start "pending"
// and may leave the register only after a hand check AND 48 h after the issuer was told
// (postable() in lib/core/types). A notice is never deleted: it is withdrawn, with a reason.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { short } from "../lib/core/rpc";
import { authorLine, type Claim, type FilingMeta, type Notice, type Ruling, type RulingSet } from "../lib/core/types";
import { log, store } from "./context";

const KIND: Record<string, Notice["kind"] | undefined> = { differs: "differs", breached: "breached", doesnt_add_up: "doesnt_add_up", changed: "changed" };
const WORD: Record<Notice["kind"], string> = { differs: "Differs", breached: "Breached", doesnt_add_up: "Doesn't add up", changed: "Changed since filing" };

function ascii(s: string) {
  return s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/§/g, "s.")
    .replace(/≥/g, ">=")
    .replace(/[^\x20-\x7E]/g, "");
}

export function claimKey(slug: string, rule: string, quote: string): string {
  return `${slug}|${rule}|${createHash("sha256").update(quote.replace(/\s+/g, " ").trim()).digest("hex").slice(0, 16)}`;
}

/** Who the notice is about, in a few words: "declared Foundation Wallet HLks...c8Fo". */
export function subjectOf(claim: Pick<Claim, "type" | "values" | "subject"> | undefined, rule: string): string {
  if (!claim) return "";
  const v = claim.values ?? {};
  if (v.address && (claim.type === "declared_wallet" || claim.type === "declared_address" || claim.type === "wallet_lock")) return `declared ${v.role ?? "wallet"} ${short(v.address, 4)}`;
  if (claim.type === "allocation_table") return "allocation table";
  if (claim.type === "term_conflict") return v.role ?? "a term stated twice";
  if (claim.type === "total_supply") return "stated supply";
  return claim.subject ?? rule;
}

/**
 * The short post, built from fields so the finding is never cut: who, where, what the chain
 * shows, what is asked, link. No tags: tagging a third party on a notice implies endorsement.
 */
export function xText(n: Pick<Notice, "id" | "issuer" | "section" | "kind" | "finding" | "demo" | "authoredBy">, subject: string, siteUrl: string): string {
  const who = n.demo ? "demonstration filing" : n.authoredBy && n.authoredBy !== "Issuer" ? `filing prepared by ${n.authoredBy}` : "filing, written by the issuer";
  const tail = n.kind === "changed" ? "Recorded for the register; explanation requested." : "Explanation requested; the issuer's reply will be published.";
  const link = ` ${siteUrl}/notices/${n.id}`;
  const finding = ascii(n.finding ?? "");
  const make = (subj: string) => ascii(`Sworn notice ${n.id} (${n.issuer} ${who}, s.${n.section}): ${subj ? subj + ": " : ""}`) + finding + ". " + tail + link;
  let t = make(subject);
  if (t.length > 270) t = make("");
  if (t.length > 270) t = ascii(`Sworn notice ${n.id} (${n.issuer}, s.${n.section}): `) + finding + "." + link;
  return t;
}

interface Withdrawal {
  id: string;
  reason: string;
}

function withdrawals(): Withdrawal[] {
  const p = path.join(process.cwd(), "filings", "withdrawals.json");
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")).withdrawals ?? [] : [];
}

/** A ruling needs a notice when it asks for an explanation (a burn recorded after filing does not). */
export function needsNotice(r: Ruling): Notice["kind"] | null {
  const k = KIND[r.verdict];
  if (!k) return null;
  if (k === "changed" && !r.explanationRequested) return null;
  return k;
}

export async function fileNotices(opts: { siteUrl?: string; trigger?: string; only?: string[] } = {}) {
  const siteUrl = opts.siteUrl ?? (process.env.SITE_URL || "https://sworn-three.vercel.app");
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  const demoMeta = await store.readJSON<FilingMeta>("public", "filings/sworn-demo/meta.json");
  const metas = demoMeta && !index.some((m) => m.slug === demoMeta.slug) ? [...index, demoMeta] : index;
  const existing = (await store.readJSON<Notice[]>("public", "notices.json")) ?? [];
  const byKey = new Map(existing.filter((n) => n.claimKey).map((n) => [n.claimKey! + "|" + n.kind, n]));
  let seq = existing.reduce((m, n) => Math.max(m, Number(n.id.slice(2))), 0);
  const out: Notice[] = [...existing];
  const added: Notice[] = [];
  const live = new Set<string>();
  for (const meta of metas) {
    if (opts.only && !opts.only.includes(meta.slug)) continue;
    const set = await store.readJSON<RulingSet>("public", `rulings/${meta.filingId}.json`);
    if (!set) continue;
    const claims = await store.readJSON<{ kept: Claim[] }>("public", `claims/${meta.filingId}.json`);
    for (const r of set.rulings) {
      const kind = needsNotice(r);
      const claim = claims?.kept.find((c) => c.id === r.claimId);
      if (!claim) continue;
      const key = claimKey(meta.slug, r.rule, claim.quote);
      if (!kind) continue;
      live.add(key + "|" + kind);
      const subject = subjectOf(claim, r.rule);
      const prev = byKey.get(key + "|" + kind);
      // A demonstration breach staged again after the last one was cured is a new event: new notice.
      const refile = prev && prev.status === "withdrawn" && meta.demo && prev.rulingHash !== r.rulingHash;
      if (prev && !refile) {
        // Same finding: keep the record, but rebuild the wording from fields (template v2).
        if (prev.status === "withdrawn") continue;
        const finding = r.headline;
        const nextText = xText({ ...prev, finding, authoredBy: meta.authoredBy ?? prev.authoredBy }, subject, siteUrl);
        if (prev.xText !== nextText || prev.claimId !== r.claimId || prev.finding !== finding) {
          prev.claimId = r.claimId;
          prev.finding = finding;
          prev.shows = r.shows;
          prev.authoredBy = meta.authoredBy ?? "Issuer";
          prev.xText = nextText;
          prev.status = prev.status ?? "open";
          (prev as any).revisedAt = new Date().toISOString();
          (prev as any).revision = "Wording rebuilt from fields under notice template v2 (author named, finding first, no tags). The finding is unchanged.";
        }
        continue;
      }
      const id = "N-" + String(++seq).padStart(4, "0");
      const n: Notice = {
        id,
        kind,
        filingId: meta.filingId,
        slug: meta.slug,
        issuer: meta.issuer,
        ticker: meta.ticker,
        claimId: r.claimId,
        claimKey: key,
        quote: claim.quote,
        section: claim.section ?? "",
        said: claim.quote.length > 200 ? claim.quote.slice(0, 197).replace(/\s+\S*$/, "") + "..." : claim.quote,
        shows: r.shows,
        finding: r.headline,
        rule: r.rule,
        createdAt: new Date().toISOString(),
        rulingHash: r.rulingHash ?? "",
        review: meta.demo ? "checked" : "pending",
        demo: !!meta.demo,
        authoredBy: meta.authoredBy ?? "Issuer",
        status: "open",
        issuerNotifiedAt: null,
        seal: null,
        xText: "",
      };
      n.xText = xText(n, subject, siteUrl);
      out.push(n);
      byKey.set(key + "|" + kind, n);
      added.push(n);
      await log({
        actor: "crier",
        action: `filed notice ${id}${meta.demo ? " (demonstration)" : ""}`,
        reason: `${opts.trigger ?? "trigger: manual (CLI)"} · ${r.rule} ruled ${WORD[kind]}; notices are filed for Differs, Breached, Doesn't add up, and Changed since filing when an explanation is requested`,
        subject: r.claimId,
        outputs: meta.demo ? "demonstration notice: published at once" : "pending: a hand check and 48 h notice to the issuer come before anything is posted",
      });
    }
  }
  // Withdrawals: a reviewer's decision (filings/withdrawals.json), or the ruling no longer stands.
  const explicit = new Map(withdrawals().map((w) => [w.id, w.reason]));
  const current = new Map<string, Ruling>();
  for (const meta of metas) {
    const set = await store.readJSON<RulingSet>("public", `rulings/${meta.filingId}.json`);
    for (const r of set?.rulings ?? []) current.set(meta.filingId + "|" + r.claimId, r);
  }
  const withdrawn: Notice[] = [];
  for (const n of out) {
    if (n.status === "withdrawn") continue;
    if (opts.only && !opts.only.includes(n.slug)) continue;
    // A newer notice on the same claim supersedes this one (demonstration re-stagings).
    const newer = out.find((x) => x !== n && x.claimKey === n.claimKey && x.kind === n.kind && x.status !== "withdrawn" && x.id > n.id);
    const now = current.get(n.filingId + "|" + n.claimId);
    const cured = now && /^Cured/.test(now.headline) ? `Cured: ${now.shows}` : null;
    const reason =
      explicit.get(n.id) ??
      (newer ? `Superseded by ${newer.id} for the same claim.` : null) ??
      (n.claimKey && !live.has(n.claimKey + "|" + n.kind) ? cured ?? "The ruling this notice rested on no longer stands after a re-run under the current rules; see the ruling page for what the chain shows now." : null);
    if (!reason) continue;
    n.status = "withdrawn";
    n.withdrawnAt = new Date().toISOString();
    n.withdrawnReason = reason;
    // a withdrawn notice is never posted, so it keeps no post text
    if (!n.demo) n.xText = "";
    withdrawn.push(n);
    await log({ actor: "crier", action: `withdrew notice ${n.id}`, reason: explicit.has(n.id) ? "reviewer decision (filings/withdrawals.json)" : "rule: a notice is withdrawn when its ruling no longer stands", subject: n.claimId, outputs: reason });
  }
  out.sort((a, b) => (a.id < b.id ? 1 : -1));
  await store.writeJSON("public", "notices.json", out);
  if (!added.length) await log({ actor: "crier", action: "no new notices", reason: opts.trigger ?? "trigger: manual (CLI)" });
  return { all: out, added, withdrawn };
}

export { authorLine };
