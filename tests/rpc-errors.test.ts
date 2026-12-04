import { describe, it, expect } from "vitest";
describe("rpc error bodies", () => {
  const busy = (b: string) => /"error"\s*:\s*\{\s*"code"\s*:\s*(429|-32005|-32004|-32009)\b/.test(b.slice(0, 200));
  it("recognises the public RPC's rate-limit answer given inside a 200 body", () => {
    expect(busy('{"jsonrpc":"2.0","error":{"code": 429,"message":"Too many requests for a specific RPC call"}, "id": 1 }')).toBe(true);
    expect(busy('{"jsonrpc":"2.0","result":{"slot":1},"id":1}')).toBe(false);
  });
});
