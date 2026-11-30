import { describe, expect, it } from "vitest";
import { isLinkTarget, readConfig } from "./config.js";

const env = {
  DATABASE_URL: "postgres://db.test/x",
  REDIS_URL: "redis://redis.test",
  GATEWAY_SECRET: "g".repeat(16),
  OPERATOR_KEY: "o".repeat(16),
  RECEIPT_SECRET: "r".repeat(16),
  PUBLIC_BASE_URL: "http://benchme.test",
  APP_TARGETS: '{"halden":"http://shops:3000/s/halden"}',
};

describe("BENCHME_LEADERBOARDS_URL", () => {
  const read = (value?: string) => readConfig(value === undefined ? env : { ...env, BENCHME_LEADERBOARDS_URL: value }).BENCHME_LEADERBOARDS_URL;

  it("is unset by default, and blank is unset (compose passes it through empty)", () => {
    expect(read()).toBeUndefined();
    expect(read("")).toBeUndefined();
  });

  it("takes a path on this host or an http(s) address", () => {
    expect(read("/leaderboards")).toBe("/leaderboards");
    expect(read("/leaderboards/cuj-v2?view=all")).toBe("/leaderboards/cuj-v2?view=all");
    expect(read("https://boards.example.org/benchme")).toBe("https://boards.example.org/benchme");
    expect(read("http://localhost:8081/leaderboards")).toBe("http://localhost:8081/leaderboards");
  });

  it("refuses anything else when the gateway starts", () => {
    for (const bad of ["leaderboards", "//elsewhere.example/boards", "javascript:alert(1)", "ftp://boards.example.org", "https://", "/leader boards", "/a\\b", "mailto:x@example.org", "data:text/html,x"]) {
      expect([bad, isLinkTarget(bad)]).toEqual([bad, false]);
      expect(() => read(bad)).toThrow(/BENCHME_LEADERBOARDS_URL: must be a path on this host \(starting with \/\) or an http\(s\) URL/);
    }
  });
});
