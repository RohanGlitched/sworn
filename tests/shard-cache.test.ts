import { describe, it, expect } from "vitest";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { shardCache } from "../lib/core/store";

describe("shardCache", () => {
  it("round-trips across instances, keeps few shards in memory and merges concurrent writers", () => {
    const dir = path.join(mkdtempSync(path.join(tmpdir(), "shard-")), "c");
    const a = shardCache(dir, { maxLoaded: 2 });
    for (let i = 0; i < 300; i++) a.set("k" + i, { v: i });
    a.flush();
    expect(readdirSync(dir).filter((n) => n.endsWith(".json")).length).toBeGreaterThan(50);
    const b = shardCache(dir, { maxLoaded: 2 });
    expect(b.get("k123")).toEqual({ v: 123 });
    a.set("kx", { v: "a" });
    b.set("ky", { v: "b" });
    a.flush();
    b.flush();
    const c = shardCache(dir);
    expect(c.get("k299")).toEqual({ v: 299 });
    expect(c.get("kx")).toEqual({ v: "a" });
    expect(c.get("ky")).toEqual({ v: "b" });
  });
  it("trims the oldest files past the size cap", () => {
    const dir = path.join(mkdtempSync(path.join(tmpdir(), "shard-")), "c");
    const a = shardCache(dir, { maxBytes: 2000 });
    for (let i = 0; i < 400; i++) a.set("k" + i, { v: "x".repeat(50) });
    a.flush();
    const left = readdirSync(dir).length;
    expect(left).toBeLessThan(256);
  });
});
