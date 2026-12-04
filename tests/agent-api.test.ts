import { readFileSync } from "node:fs";
import path from "node:path";
// The agent interfaces read the committed public data (file store) and must never carry a withheld finding.
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { checkToken, getRuling, getSealView, listNotices } from "../lib/server/agentapi";
import { getFiling, getRegister } from "../lib/server/data";
import { POST as mcp } from "../app/api/mcp/route";

const rpc = (method: string, params?: any, id: any = 1) => mcp(new Request("http://x/api/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) })).then((r) => r.json());

describe("check_token", () => {
  it("rejects a malformed mint and answers an unknown one without claiming anything", async () => {
    expect((await checkToken("nope")).ok).toBe(false);
    const r: any = await checkToken("So11111111111111111111111111111111111111112");
    expect(r.body.filingFound).toBe(false);
  });
  it("answers every register mint, with counts that never name a withheld verdict", async () => {
    const reg = await getRegister();
    for (const row of reg.rows) {
      const r: any = await checkToken(row.meta.mint);
      expect(r.body.filingFound).toBe(true);
      expect(typeof r.body.openNotices).toBe("number");
      if (r.body.rulings?.under_review) expect(r.body.status).toBe("not_final");
      expect(JSON.stringify(r.body)).not.toMatch(/withheld|"finding"|xText/);
    }
  });
});

describe("check_token and Coingecko-data checks", () => {
  it("never counts a C-102 ruling (a check on Coingecko's data) against the issuer", async () => {
    const reg = await getRegister();
    let seen = 0;
    for (const row of reg.rows) {
      const r: any = await checkToken(row.meta.mint);
      const dc = r.body.coingeckoDataChecks ?? [];
      if (!dc.length) continue;
      seen++;
      const f: any = await getFiling(row.meta.slug);
      const raw = f?.rulings?.counts ?? {};
      for (const d of dc) expect(r.body.rulings[d.verdict]).toBe(raw[d.verdict] - dc.filter((x: any) => x.verdict === d.verdict).length);
      expect(r.body.summary).not.toMatch(/Coingecko's data/);
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe("MCP", () => {
  it("initialises and lists four read-only tools", async () => {
    const i = await rpc("initialize", { protocolVersion: "2025-06-18" });
    expect(i.result.serverInfo.name).toBe("sworn");
    const t = await rpc("tools/list");
    expect(t.result.tools.map((x: any) => x.name)).toEqual(["check_token", "get_ruling", "list_notices", "get_seal"]);
    expect(t.result.tools.every((x: any) => x.annotations.readOnlyHint)).toBe(true);
  });
  it("calls the tools", async () => {
    const reg = await getRegister();
    const c = await rpc("tools/call", { name: "check_token", arguments: { mint: reg.rows[0].meta.mint } });
    expect(c.result.isError).toBe(false);
    const s = await rpc("tools/call", { name: "get_seal", arguments: {} });
    expect(s.result.structuredContent.root).toMatch(/^[0-9a-f]{64}$/);
    const n = await rpc("tools/call", { name: "list_notices", arguments: {} });
    expect(Array.isArray(n.result.structuredContent.notices)).toBe(true);
    const bad = await rpc("tools/call", { name: "nope", arguments: {} });
    expect(bad.error.code).toBe(-32602);
  });
  it("a notification gets 202 and an unknown method an error", async () => {
    const r = await mcp(new Request("http://x", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) }));
    expect(r.status).toBe(202);
    expect((await rpc("bogus")).error.code).toBe(-32601);
  });
  it("a ruling under review is only its projection", async () => {
    const notices: any[] = await listNotices({ status: "under_review" });
    for (const n of notices) expect(Object.keys(n).sort()).toEqual(["contact", "createdAt", "id", "issuer", "issuerNotifiedAt", "slug", "status", "ticker"]);
    const reg = await getRegister();
    for (const row of reg.rows) {
      const rs: any = await rpc("tools/call", { name: "get_ruling", arguments: { claim_id: row.meta.slug + "-c01" } });
      const j = JSON.stringify(rs);
      if (/under_review/.test(j)) expect(j).not.toMatch(/"shows": "[^"]/);
    }
    const sv: any = await getSealView();
    expect(sv.count).toBeGreaterThan(0);
    const metaplex = JSON.parse(readFileSync(path.join(process.cwd(), "data/public/rulings", reg.rows.find((r: any) => r.meta.slug === "metaplex")!.meta.filingId + ".json"), "utf8"));
    expect(await getRuling(metaplex.rulings.find((r: any) => r.verdict !== "under_review").claimId)).toBeTruthy(); // the snapshot carries public ids
  });
});
