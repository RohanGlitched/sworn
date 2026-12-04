// Public claim ids: no order, no gaps, no internal-style id in anything the public sees; a ruling's hash commits to its public form.
import { describe, expect, it } from "vitest";
import { makePublicIds } from "../lib/core/pubids";
import { hashRulingObject } from "../lib/core/hash";
import { PublicIdStore } from "../lib/core/pubstore";
import { LocalStore } from "../lib/core/store";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const P = makePublicIds("test-salt", ["acme", "ai-rig-complex"]);
const INTERNAL = /(?<![A-Za-z0-9-])[a-z0-9-]+-c\d+(?![A-Za-z0-9-])/;

describe("public claim ids", () => {
  it("are slug + 6 hex, stable, and never look like an internal id", () => {
    const ids = Array.from({ length: 300 }, (_, i) => P.pub(`acme-c${i + 1}`));
    expect(ids[4]).toMatch(/^acme-[0-9a-f]{6}$/);
    expect(P.pub("acme-c5")).toBe(ids[4]);
    expect(new Set(ids).size).toBe(300);
    for (const id of ids) expect(INTERNAL.test(id)).toBe(false);
    expect(makePublicIds("other-salt", ["acme"]).pub("acme-c5")).not.toBe(ids[4]);
  });
  it("order and gaps say nothing: ids of consecutive claims are unrelated", () => {
    const ids = [1, 2, 3, 4].map((n) => P.pub(`acme-c${n}`));
    expect([...ids].sort()).not.toEqual(ids);
  });
  it("rewrites every internal id in strings, arrays and keys, leaves everything else, and is idempotent", () => {
    const v = { "acme-c4": "see acme-c04 and ai-rig-complex-c12, not acme-c4x or other-c3", list: ["acme-c4"], n: 4 };
    const out = P.publicize(v);
    expect(JSON.stringify(out)).not.toMatch(/acme-c0?4\b/);
    expect(JSON.stringify(out)).toContain("other-c3");
    expect(out.n).toBe(4);
    expect(P.publicize(out)).toEqual(out);
    expect(P.publicize("held-ab12cd34")).toBe("held-ab12cd34");
  });
});

describe("a ruling's hash commits to its public form", () => {
  const r: any = { claimId: "acme-c4", filingId: "f", rule: "W-201", ruleVersion: 1, verdict: "holds", headline: "h (acme-c3)", said: "s", shows: "x", exhibits: [{ source: "filing", label: "Filing §5 (acme-c4)" }] };
  it("is the same for the stored (internal) and the served (public) object", () => {
    expect(hashRulingObject(r, P)).toBe(hashRulingObject(P.publicize(r), P));
    expect(hashRulingObject(r, P)).not.toBe(hashRulingObject(r)); // version 3 differs from the older internal-id hash
  });
});

describe("the site's store serves public ids only", () => {
  it("rewrites the public area, not the state area", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "pid-"));
    for (const d of ["public/claims", "public/filings", "state"]) mkdirSync(path.join(root, d), { recursive: true });
    writeFileSync(path.join(root, "public/filings/index.json"), JSON.stringify([{ slug: "acme" }]));
    writeFileSync(path.join(root, "public/claims/f.json"), JSON.stringify({ kept: [{ id: "acme-c4" }, { id: "acme-c6" }] }));
    writeFileSync(path.join(root, "public/log.jsonl"), '{"subject":"acme-c4"}\n');
    writeFileSync(path.join(root, "state/public-id-salt.json"), JSON.stringify({ salt: "s" }));
    writeFileSync(path.join(root, "state/held.json"), JSON.stringify(["acme-c4"]));
    const s = new PublicIdStore(new LocalStore(root));
    const claims: any = await s.readJSON("public", "claims/f.json");
    expect(JSON.stringify(claims)).not.toMatch(INTERNAL);
    expect(claims.kept[0].id).toMatch(/^acme-[0-9a-f]{6}$/);
    expect(await s.readText("public", "log.jsonl")).not.toMatch(INTERNAL);
    expect(await s.readJSON("state", "held.json")).toEqual(["acme-c4"]);
  });
});
