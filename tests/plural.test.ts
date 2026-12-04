import { describe, expect, it } from "vitest";
import { nOf, plural } from "../lib/core/numbers";
import { makePublicIds } from "../lib/core/pubids";

describe("counts in ruling text", () => {
  it("says 1 wallet holds, 2 wallets hold", () => {
    expect(nOf(1, "wallet")).toBe("1 wallet");
    expect(nOf(2, "wallet")).toBe("2 wallets");
    expect(nOf(0, "claim")).toBe("0 claims");
    expect(plural(1, "holds", "hold")).toBe("holds");
    expect(plural(3, "holds", "hold")).toBe("hold");
    expect(nOf(1, "monthly window")).toBe("1 monthly window");
  });
});

describe("demonstration ids", () => {
  it("are shown in public form, and only for the demonstration slug", () => {
    const D = makePublicIds("salt", ["sworn-demo"]);
    const out = D.publicize({ reason: "changed: sworn-demo-c03: Breached → Holds", subject: "sworn-demo", other: "acme-c03" });
    expect(out.reason).toMatch(/^changed: sworn-demo-[0-9a-f]{6}: Breached → Holds$/);
    expect(out.subject).toBe("sworn-demo");
    expect(out.other).toBe("acme-c03");
  });
});

describe("demonstration ids from the store", () => {
  it("are set when the public ids load, though the demonstration filing is not in the index", async () => {
    const { loadPublicIds } = await import("../lib/core/pubstore");
    const { getDemoPublicIds } = await import("../lib/core/pubids");
    const files: Record<string, unknown> = { "state/public-id-salt.json": { salt: "s" }, "public/filings/index.json": [{ slug: "acme" }] };
    const raw: any = { readJSON: async (a: string, k: string) => files[`${a}/${k}`] ?? null };
    await loadPublicIds(raw, false);
    expect(getDemoPublicIds()!.publicize("sworn-demo-c03")).toMatch(/^sworn-demo-[0-9a-f]{6}$/);
    expect(getDemoPublicIds()!.publicize("acme-c03")).toBe("acme-c03");
  });
});
