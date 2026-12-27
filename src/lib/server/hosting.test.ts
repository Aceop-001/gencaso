import { describe, expect, it } from "vitest";
import { readObject } from "./clientId";
import { evictOldest } from "./evict";
import { allow } from "./ratelimit";
import { streamJson } from "./streamJson";

const req = (body: string) => new Request("http://x/", { method: "POST", body });

describe("hosting helpers", () => {
  it("streams JSON larger than one chunk unchanged, including multi-byte text", async () => {
    const value = { rows: Array.from({ length: 40_000 }, (_, i) => ({ i, name: "￥ 所得 — ok" })) };
    expect(await streamJson(value).json()).toEqual(value);
  });
  it("accepts only JSON objects as a body", async () => {
    expect(await readObject(req('{"address":"demo"}'))).toEqual({ address: "demo" });
    for (const bad of ["null", "5", "[]", "{oops"]) expect(await readObject(req(bad))).toBeUndefined();
  });
  it("evicts oldest first and always keeps the newest", () => {
    const m = new Map([["a", 5], ["b", 5], ["c", 5]]);
    evictOldest(m, (v) => v, 10);
    expect([...m.keys()]).toEqual(["b", "c"]);
    evictOldest(m, (v) => v, 1);
    expect([...m.keys()]).toEqual(["c"]);
  });
  it("limits a client to 10 analyses, then refills", () => {
    const t = 1_000_000;
    for (let i = 0; i < 10; i++) expect(allow("t1", t).ok).toBe(true);
    expect(allow("t1", t)).toEqual({ ok: false, retryAfterS: 6 });
    expect(allow("t2", t).ok).toBe(true);
    expect(allow("t1", t + 10_000).ok).toBe(true);
  });
});
