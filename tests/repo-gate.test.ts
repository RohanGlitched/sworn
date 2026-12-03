// What is committed to the public repository must pass the same publication gate as the site:
// a ruling that asks the issuer for an explanation shows only "Under review" until its notice is
// checked by hand.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { asksExplanation, scrubEntry } from "../lib/core/publication";

const root = path.join(process.cwd(), "data", "public");
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const notices: any[] = existsSync(path.join(root, "notices.json")) ? JSON.parse(readFileSync(path.join(root, "notices.json"), "utf8")) : [];
const open = notices.filter((n) => !n.demo && (n.status ?? "open") === "open" && n.review !== "checked");

describe("the committed data is the gated projection", () => {
  it("no committed ruling asks for an explanation while it is not published", () => {
    const bad: string[] = [];
    for (const f of walk(path.join(root, "rulings")).filter((x) => /rulings[\/][^\/]+\.json$/.test(x))) {
      const set = JSON.parse(readFileSync(f, "utf8"));
      for (const r of set.rulings ?? []) if (r.verdict !== "under_review" && asksExplanation(r)) bad.push(`${path.basename(f)} ${r.claimId} ${r.verdict}`);
    }
    expect(bad).toEqual([]);
  });
  it("no committed history entry names a verdict for a claim under review", () => {
    const held = new Set(open.map((n) => n.claimId).filter(Boolean));
    const bad: string[] = [];
    for (const f of walk(path.join(root, "rulings", "history"))) {
      const h = JSON.parse(readFileSync(f, "utf8"));
      for (const [id, v] of h.verdicts ?? []) if (held.has(id) && v !== "under_review") bad.push(`${path.basename(f)} ${id}`);
    }
    expect(bad).toEqual([]);
  });
  it("the log keeps no verdict word for a withheld claim", () => {
    const e = { at: "", runId: "r", actor: "crier", action: "filed notice N-0042", reason: "A-301 ruled doesnt add up; notices are filed", subject: "acme-c5" } as any;
    const s = scrubEntry(e, [{ claimId: "acme-c5", headline: "x", notice: "N-0042", slug: "acme" }]);
    expect(s.reason).not.toMatch(/doesnt add up/);
    const x = scrubEntry({ ...e, actor: "examiner", action: "ruled 12 claims", subject: "acme", reason: "t", outputs: "3 Holds, 1 Differs, 1 Doesn't add up, 7 Can't check · 9 large holders" } as any, [{ claimId: "acme-c5", headline: "x", notice: "N-0042", slug: "acme" }]);
    expect(x.outputs).toBe("3 Holds, 7 Can't check · 9 large holders");
  });
});
