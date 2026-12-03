// crier: files a notice for every ruling that needs an answer. Copy comes from a fixed
// template built from fields (code, not model). Notices about real issuers start "pending"
// and may leave the register only after a hand check AND 48 h after the issuer was told
// (postable() in lib/core/types). A notice is never deleted: it is withdrawn, with a reason.
import { readFull } from "./publish";
import { asksExplanation } from "../lib/core/publication";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { short } from "../lib/core/rpc";
import { ISSUER_REPLY_LABEL, NOTICE_FILES, issuerReplyUrl, publicView } from "../lib/core/notices";
import { authorLine, postable, type Claim, type FilingMeta, type Notice, type Ruling, type RulingSet } from "../lib/core/types";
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
  const tail = "Explanation requested.";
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
  /** Omitted for a notice already withdrawn whose recorded reason stays private (state/notices.json). */
  reason?: string;
}

function withdrawals(): Withdrawal[] {
  const p = path.join(process.cwd(), "filings", "withdrawals.json");
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")).withdrawals ?? [] : [];
}

/** A ruling needs a notice when it asks for an explanation (a burn recorded after filing does not). */
export function needsNotice(r: Ruling): Notice["kind"] | null {
  return asksExplanation(r) ? KIND[r.verdict] ?? null : null;
}

/** Read one partition of notices: the real ones (full record, state) or the demonstration ones. */
export async function readNotices(demo: boolean): Promise<Notice[]> {
  const f = demo ? NOTICE_FILES.demo : NOTICE_FILES.real;
  const got = await store.readJSON<Notice[]>(f.area, f.key);
  if (got) return got;
  // before the split, every notice sat in public/notices.json
  const legacy = (await store.readJSON<Notice[]>("public", "notices.json")) ?? [];
  return legacy.filter((n) => !!n.demo === demo && !n.underReview);
}

/** Write one partition; for real notices also the public view (under review: existence only). */
export async function writeNotices(demo: boolean, all: Notice[]) {
  all.sort((a, b) => (a.id < b.id ? 1 : -1));
  // every notice names where the issuer replies (a public issue; never an email address)
  for (const n of all) n.issuerChannel = { label: ISSUER_REPLY_LABEL, url: issuerReplyUrl() };
  if (demo) return store.writeJSON(NOTICE_FILES.demo.area, NOTICE_FILES.demo.key, all);
  await store.writeJSON(NOTICE_FILES.real.area, NOTICE_FILES.real.key, all);
  await store.writeJSON(NOTICE_FILES.realPublic.area, NOTICE_FILES.realPublic.key, all.map(publicView));
}

const closed = (n: Notice) => n.status === "withdrawn" || n.status === "cured";

/**
 * File, sync and withdraw notices for one partition: real filings (the default) or the
 * demonstration filing (`only: ["sworn-demo"]` or `demo: true`). An open notice is rebuilt from
 * the current ruling on every run (finding, what the chain shows, ruling hash, author); when the
 * ruling hash moves, the old seal is kept in priorSeals and the notice is sealed again.
 */
export async function fileNotices(opts: { siteUrl?: string; trigger?: string; only?: string[]; demo?: boolean } = {}) {
  const siteUrl = opts.siteUrl ?? (process.env.SITE_URL || "https://sworn-three.vercel.app");
  const demo = opts.demo ?? (!!opts.only?.length && opts.only.every((s) => s === "sworn-demo"));
  const index = (await store.readJSON<FilingMeta[]>("public", "filings/index.json")) ?? [];
  const demoMeta = await store.readJSON<FilingMeta>("public", "filings/sworn-demo/meta.json");
  const metas = demo ? (demoMeta ? [demoMeta] : []) : index.filter((m) => !m.demo);
  const existing = await readNotices(demo);
  const prefix = demo ? "D-" : "N-";
  const byKey = new Map<string, Notice>();
  for (const n of [...existing].sort((a, b) => (a.id < b.id ? -1 : 1))) if (n.claimKey) byKey.set(n.claimKey + "|" + n.kind, n);
  let seq = existing.reduce((m, n) => (n.id.startsWith(prefix) ? Math.max(m, Number(n.id.slice(2)) || 0) : m), 0);
  const out: Notice[] = [...existing];
  const added: Notice[] = [];
  const live = new Set<string>();
  const now = new Date().toISOString();
  const authorOf = new Map(metas.map((m) => [m.slug, m.authoredBy ?? "Issuer"]));
  const subjects = new Map<string, string>();
  for (const meta of metas) {
    if (opts.only && !opts.only.includes(meta.slug)) continue;
    const set = await readFull(meta.filingId);
    if (!set) continue;
    const claims = await store.readJSON<{ kept: Claim[] }>("public", `claims/${meta.filingId}.json`);
    for (const r of set.rulings) {
      const kind = needsNotice(r);
      const claim = claims?.kept.find((c) => c.id === r.claimId);
      if (!claim || !kind) continue;
      const key = claimKey(meta.slug, r.rule, claim.quote);
      live.add(key + "|" + kind);
      const subject = subjectOf(claim, r.rule);
      const prev = byKey.get(key + "|" + kind);
      // A demonstration breach staged again after the last one was cured is a new event: new notice.
      const refile = prev && closed(prev) && meta.demo && prev.rulingHash !== r.rulingHash;
      if (prev && !refile) {
        if (closed(prev)) continue;
        subjects.set(prev.id, subject);
        const authoredBy = meta.authoredBy ?? "Issuer";
        const hash = r.rulingHash ?? "";
        const moved = prev.finding !== r.headline || prev.shows !== r.shows || prev.rulingHash !== hash || prev.claimId !== r.claimId || prev.authoredBy !== authoredBy;
        if (!moved) continue;
        if (prev.rulingHash !== hash && prev.seal?.tx) {
          prev.priorSeals = [...(prev.priorSeals ?? []), { ...prev.seal, rulingHash: prev.rulingHash }];
          prev.seal = null; // sealNotices seals it again with the current hash
        }
        const was = prev.finding;
        Object.assign(prev, { claimId: r.claimId, finding: r.headline, shows: r.shows, rulingHash: hash, authoredBy, revisedAt: now });
        prev.revision = was !== r.headline ? `Rebuilt from the current ruling; the finding was "${was}".` : "Rebuilt from the current ruling (same finding; evidence or ruling hash updated).";
        await log({ actor: "crier", action: `synced notice ${prev.id} to the current ruling`, reason: `${opts.trigger ?? "trigger: manual (CLI)"} · rule: an open notice always shows the ruling it rests on now`, subject: r.claimId, outputs: r.headline });
        continue;
      }
      const id = prefix + String(++seq).padStart(4, "0");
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
        createdAt: now,
        rulingHash: r.rulingHash ?? "",
        review: meta.demo ? "checked" : "pending",
        demo: !!meta.demo,
        authoredBy: meta.authoredBy ?? "Issuer",
        status: "open",
        issuerNotifiedAt: null,
        seal: null,
        xText: "",
      };
      subjects.set(id, subject);
      out.push(n);
      byKey.set(key + "|" + kind, n);
      added.push(n);
      await log({
        actor: "crier",
        action: `filed notice ${id}${meta.demo ? " (demonstration)" : ""}`,
        reason: `${opts.trigger ?? "trigger: manual (CLI)"} · ${r.rule} ruled ${WORD[kind]}; notices are filed for Differs, Breached, Doesn't add up, and Changed since filing when an explanation is requested`,
        subject: r.claimId,
        outputs: meta.demo ? "demonstration notice: published at once" : "under review: a hand check and 48 h notice to the issuer come before anything is published",
      });
    }
  }
  // Withdrawals: a reviewer's decision (filings/withdrawals.json), or the ruling no longer stands.
  // A demonstration breach that was put back is "cured", not withdrawn.
  const explicit = new Map(withdrawals().filter((w) => !!w.reason).map((w) => [w.id, w.reason as string]));
  const current = new Map<string, Ruling>();
  for (const meta of metas) {
    const set = await readFull(meta.filingId);
    for (const r of set?.rulings ?? []) current.set(meta.filingId + "|" + r.claimId, r);
  }
  const withdrawn: Notice[] = [];
  // A correction to a recorded reason (filings/withdrawals.json): the old withdrawal seal is kept
  // and the withdrawal is sealed again with the corrected reason.
  for (const n of out) {
    const want = explicit.get(n.id);
    if (!closed(n) || n.status !== "withdrawn" || want === undefined || n.withdrawnReason === want) continue;
    if (n.withdrawalSeal?.tx) n.priorWithdrawalSeals = [...(n.priorWithdrawalSeals ?? []), n.withdrawalSeal];
    n.withdrawalSeal = null;
    n.withdrawnReason = want;
    n.reasonCorrectedAt = now;
    await log({ actor: "crier", action: `corrected the recorded reason of notice ${n.id}`, reason: "reviewer decision (filings/withdrawals.json)", subject: n.claimId, outputs: "the withdrawal will be sealed again with the corrected reason" });
  }
  for (const n of out) {
    if (closed(n)) continue;
    if (opts.only && !opts.only.includes(n.slug)) continue;
    // A newer notice on the same claim supersedes this one (demonstration re-stagings).
    const newer = out.find((x) => x !== n && x.claimKey === n.claimKey && x.kind === n.kind && !closed(x) && x.id > n.id);
    const nowR = current.get(n.filingId + "|" + n.claimId);
    const cured = nowR && /^Cured/.test(nowR.headline) ? `Cured: ${nowR.shows}` : null;
    const gone = n.claimKey && !live.has(n.claimKey + "|" + n.kind);
    // A real notice is withdrawn only by a person (filings/withdrawals.json). A run that no longer
    // finds its ruling (a failed read, a cap, a rule change) never withdraws it: it is flagged for
    // a hand check and stays as it is. Only demonstration notices cure or supersede by rule.
    if (!n.demo && !explicit.has(n.id)) {
      if (gone && !n.ruleMoved) {
        n.ruleMoved = now;
        await log({ actor: "crier", action: `notice ${n.id} no longer matches a current ruling; held open for a hand check`, reason: "rule: no automatic withdrawal of a real notice", subject: n.claimId });
      }
      continue;
    }
    const reason = explicit.get(n.id) ?? (newer ? `Superseded by ${newer.id} for the same claim.` : null) ?? (gone ? cured ?? "The ruling this notice rested on no longer stands after a re-run under the current rules; see the ruling page for what the chain shows now." : null);
    if (!reason) continue;
    n.status = n.demo && cured && !explicit.has(n.id) && !newer ? "cured" : "withdrawn";
    n.withdrawnAt = now;
    n.withdrawnReason = reason;
    withdrawn.push(n);
    await log({
      actor: "crier",
      action: `${n.status === "cured" ? "marked cured" : "withdrew"} notice ${n.id}`,
      reason: explicit.has(n.id) ? "reviewer decision (filings/withdrawals.json)" : n.status === "cured" ? "rule: a demonstration breach that was put back is cured" : "rule: a notice is withdrawn when its ruling no longer stands",
      subject: n.claimId,
      outputs: n.demo ? reason : "(reason kept private: the notice was never checked by hand)",
    });
  }
  // Every notice names the filing's author as the filing does, and keeps post text only while it
  // may be posted (postable(): a demonstration, or hand-checked and 48 h after the issuer was told).
  for (const n of out) {
    const a = authorOf.get(n.slug);
    if (a && n.authoredBy !== a) n.authoredBy = a;
    if (closed(n)) {
      if (!n.demo) n.xText = "";
      continue;
    }
    n.xText = postable(n).ok ? xText(n, subjects.get(n.id) ?? "", siteUrl) : "";
  }
  await writeNotices(demo, out);
  if (!added.length) await log({ actor: "crier", action: "no new notices", reason: opts.trigger ?? "trigger: manual (CLI)" });
  return { all: out, added, withdrawn };
}

export { authorLine };
