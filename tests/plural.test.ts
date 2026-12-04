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
