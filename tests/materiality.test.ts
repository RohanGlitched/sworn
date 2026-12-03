import { describe, expect, it } from "vitest";
import { isMaterial } from "../worker/materiality";

describe("watcher materiality", () => {
  const jto = { supply: 1_000_000_000, priceUsd: 0.5 };
  it("treats 0.3 tokens in a 210M wallet as dust", () => {
    expect(isMaterial({ ruled: 210_000_000, now: 210_000_000.3, ...jto }).material).toBe(false);
  });
  it("counts a move of more than 0.01% of supply, or $1,000", () => {
    expect(isMaterial({ ruled: 210_000_000, now: 209_800_000, ...jto }).material).toBe(true); // 0.02% of supply
    expect(isMaterial({ ruled: 100, now: 3_000, supply: 1e12, priceUsd: 1 }).material).toBe(true); // $2,900
  });
  it("an emptied wallet is always material, and an unknown size is not called dust", () => {
    expect(isMaterial({ ruled: 5, now: 0, supply: 1e12, priceUsd: 0.0001 }).material).toBe(true);
    expect(isMaterial({ ruled: 5, now: 6, supply: null, priceUsd: null }).material).toBe(true);
  });
});
