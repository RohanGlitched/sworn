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

/** A contact address, shown only when the operator sets CONTACT_EMAIL (server side). None is invented. */
export const contactEmail = (): string | null => (typeof process !== "undefined" && process.env.CONTACT_EMAIL ? process.env.CONTACT_EMAIL : null);

/** A real notice that has not been checked by hand stays under review: not public yet. */
export function underReview(n: Pick<Notice, "demo" | "status" | "review">): boolean {
  return !n.demo && (n.status ?? "open") === "open" && n.review !== "checked";
}

/** The public projection of a notice: under review, only that it exists and for which filing. */
export function publicView(n: Notice): Notice {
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
    seal: null,
    underReview: true,
  };
}

/** What the public API returns for a notice under review: its number, filing and status only. */
export function apiView(n: Notice) {
  if (!n.underReview && !underReview(n)) return n;
  return { id: n.id, slug: n.slug, issuer: n.issuer, ticker: n.ticker, createdAt: n.createdAt, status: "under_review", issuerNotifiedAt: n.issuerNotifiedAt ?? null, contact: CONTACT_URL };
}
