// Where notices live, and what of a notice may be shown in public.
//  · real notices, full record: state/notices.json (private; only the worker reads it)
//  · real notices, public view: public/notices.json (a notice still under review shows only
//    that it exists: no verdict, no finding, no quote, no post text)
//  · demonstration notices: public/demo/notices.json, numbered D-0001… (Sworn's own devnet token)
import type { Notice } from "./types";

export const NOTICE_FILES = {
  real: { area: "state" as const, key: "notices.json" },
  realPublic: { area: "public" as const, key: "notices.json" },
  demo: { area: "public" as const, key: "demo/notices.json" },
};

/** Where an issuer (or anyone) writes about a notice. No email address is published. */
export const CONTACT_URL = "https://github.com/RohanGlitched/sworn/issues";

/** Where an issuer replies: a public GitHub issue from the template (env CONTACT_URL overrides). */
export const ISSUER_REPLY_URL_DEFAULT = "https://github.com/RohanGlitched/sworn/issues/new?template=issuer-reply.md";
export const issuerReplyUrl = (): string => (typeof process !== "undefined" && process.env.CONTACT_URL ? process.env.CONTACT_URL : ISSUER_REPLY_URL_DEFAULT);
export const ISSUER_REPLY_LABEL = "Issuers reply here";
/** No email address is ever published or kept: always null (kept so older imports still compile). */
export const contactEmail = (): string | null => null;

/** A real notice that has not been checked by hand stays under review: not public yet. */
export function underReview(n: Pick<Notice, "demo" | "status" | "review">): boolean {
  return !n.demo && (n.status ?? "open") === "open" && n.review !== "checked";
}

/** The public projection of a notice: under review, only that it exists and for which filing. */
export const STUB_REASON =
  "Withdrawn before any hand check. Sworn keeps the text of a notice that was never reviewed private; it is not published. The withdrawal itself is sealed on Solana devnet.";

/** A real notice that was withdrawn (or is otherwise closed) without ever being checked by hand. */
export function neverReviewed(n: Pick<Notice, "demo" | "status" | "review">): boolean {
  return !n.demo && (n.status === "withdrawn" || n.status === "cured") && n.review !== "checked";
}

export function publicView(n: Notice): Notice {
  if (neverReviewed(n)) {
    // a stub: number, filing, dates and seals. No claim, quote, finding, post text or reason.
    return {
      id: n.id,
      kind: undefined as unknown as Notice["kind"],
      filingId: n.filingId,
      slug: n.slug,
      issuer: n.issuer,
      ticker: n.ticker,
      claimId: "",
      section: "",
      said: "",
      shows: "",
      rule: "",
      createdAt: n.createdAt,
      rulingHash: "",
      xText: "",
      review: n.review,
      demo: false,
      authoredBy: n.authoredBy,
      status: n.status,
      issuerNotifiedAt: n.issuerNotifiedAt ?? null,
      issuerChannel: n.issuerChannel,
      seal: n.seal ?? null,
      withdrawnAt: n.withdrawnAt,
      withdrawnReason: STUB_REASON,
      withdrawalSeal: n.withdrawalSeal ?? null,
      stub: true,
    };
  }
  if (!underReview(n)) return n;
  return {
    id: n.id,
    kind: undefined as unknown as Notice["kind"], // not shown while under review
    filingId: n.filingId,
    slug: n.slug,
    issuer: n.issuer,
    ticker: n.ticker,
    claimId: "",
    section: "",
    said: "",
    shows: "",
    rule: "",
    createdAt: n.createdAt,
    rulingHash: "",
    xText: "",
    review: n.review,
    demo: false,
    authoredBy: n.authoredBy,
    status: "open",
    issuerNotifiedAt: n.issuerNotifiedAt ?? null,
    issuerChannel: n.issuerChannel,
    seal: null,
    underReview: true,
  };
}

/** What the public API returns for a notice under review: its number, filing and status only. */
export function apiView(n: Notice) {
  if (n.stub) return { id: n.id, slug: n.slug, issuer: n.issuer, ticker: n.ticker, createdAt: n.createdAt, status: n.status, withdrawnAt: n.withdrawnAt, reason: STUB_REASON, seal: n.seal ?? null, withdrawalSeal: n.withdrawalSeal ?? null, contact: CONTACT_URL };
  if (!n.underReview && !underReview(n)) return n;
  return { id: n.id, slug: n.slug, issuer: n.issuer, ticker: n.ticker, createdAt: n.createdAt, status: "under_review", issuerNotifiedAt: n.issuerNotifiedAt ?? null, contact: CONTACT_URL };
}
