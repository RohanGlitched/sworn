// The issuer-reply Blink: spec headers, devnet only, and nothing under review is ever offered.
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { DEVNET_ID, validateAction, validateHeaders } from "../lib/actions";
import { GET, OPTIONS } from "../app/api/actions/reply/[notice]/route";
import { GET as actionsJson } from "../app/actions.json/route";
import { cleanReply, memoText } from "../lib/server/reply";

// the first notice the committed public data lists as under review
import { readFileSync } from "node:fs";
const UNDER_REVIEW: string = JSON.parse(readFileSync("data/public/notices.json", "utf8")).find((n: any) => n.underReview).id;
const ctx = (notice: string) => ({ params: Promise.resolve({ notice }) });

describe("reply Blink", () => {
  it("answers a public notice with a spec-conforming card on devnet", async () => {
    const r = await GET(new Request("http://x/api/actions/reply/D-0025"), ctx("D-0025"));
    expect(r.status).toBe(200);
    expect(validateHeaders(r.headers)).toEqual([]);
    expect(r.headers.get("x-blockchain-ids")).toBe(DEVNET_ID);
    const card = await r.json();
    expect(validateAction(card)).toEqual([]);
    expect(card.links.actions.map((a: any) => a.label)).toEqual(["Acknowledge", "Dispute", "Reply"]);
  });
  it("refuses a notice under review and an unknown one, and never names what is under review", async () => {
    const h = await GET(new Request("http://x"), ctx(UNDER_REVIEW));
    expect(h.status).toBe(404);
    expect(await h.text()).not.toMatch(/finding|shows|said|rule/i);
    expect((await GET(new Request("http://x"), ctx("N-9999"))).status).toBe(404);
  });
  it("OPTIONS carries the spec headers; actions.json maps notices to the action", async () => {
    expect(validateHeaders(OPTIONS().headers)).toEqual([]);
    const j = await (await actionsJson()).json();
    expect(j.rules[0]).toEqual({ pathPattern: "/notices/*", apiPath: "/api/actions/reply/*" });
  });
  it("a reply is cleaned and capped, and the memo names the notice", () => {
    expect(cleanReply("<b>hi</b>\n\n" + "x".repeat(400)).length).toBe(280);
    const m = memoText({ id: "N-0008", rulingHash: "abcdef0123456789" } as any, "dispute", "we disagree");
    expect(m).toBe("sworn-reply/1 N-0008 dispute h=abcdef012345 | we disagree");
    expect(Buffer.byteLength(memoText({ id: "N-0008", rulingHash: "a".repeat(64) } as any, "comment", "é".repeat(280)))).toBeLessThan(566);
  });
});
