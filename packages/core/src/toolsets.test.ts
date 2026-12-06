import { describe, expect, it } from "vitest";
import { BadToolsetError, ToolsetSelection, compareToolsetVersions, isToolsetId, parseToolsetRef, resolveToolsetRef } from "./toolsets.js";
import { TOOLSET_HEADER, TOOLSET_SIG_HEADER, signToolsetHeader, toolsetFromHeaders, toolsetHeaders } from "./workspace-header.js";

describe("a toolset's name", () => {
  it.each([
    ["native@1", { name: "native", version: "1" }],
    ["common@0.1.0", { name: "common", version: "0.1.0" }],
    ["plain-words@12.4", { name: "plain-words", version: "12.4" }],
    ["common", { name: "common", version: null }],
  ])("reads %j", (text, ref) => {
    expect(parseToolsetRef(text)).toEqual(ref);
    expect(isToolsetId(text)).toBe(ref.version !== null);
  });

  it.each(["", "Common@1", "common@", "common@v1", "common@1.2.3.4", "common@01", "common tools@1", "@1", "common@1@2", "-common@1"])("refuses %j, saying how a toolset is named", (text) => {
    expect(() => parseToolsetRef(text)).toThrow(BadToolsetError);
    expect(() => parseToolsetRef(text)).toThrow(/<name>@<version>/);
    expect(isToolsetId(text)).toBe(false);
  });

  it("orders versions as numbers, part by part", () => {
    expect(["1.10", "1.9", "2", "1", "1.0.1", "0.9"].sort(compareToolsetVersions)).toEqual(["0.9", "1", "1.0.1", "1.9", "1.10", "2"]);
    expect(compareToolsetVersions("1", "1.0")).toBe(0);
  });

  it("resolves a name without a version to the highest version published, and a whole id only to itself", () => {
    const published = ["native@1", "common@1", "common@1.10", "common@1.9", "commoner@7"];
    expect(resolveToolsetRef(parseToolsetRef("common"), published)).toBe("common@1.10");
    expect(resolveToolsetRef(parseToolsetRef("common@1"), published)).toBe("common@1");
    expect(resolveToolsetRef(parseToolsetRef("common@2"), published)).toBeNull();
    // A name is the whole name: "common" is not "commoner".
    expect(resolveToolsetRef(parseToolsetRef("comm"), published)).toBeNull();
  });
});

describe("ToolsetSelection", () => {
  it.each([
    ["common@1", "common@1"],
    ["*=common@1", "common@1"],
    ["stays=common@1", "stays=common@1"],
    [" tables = native@1 , stays=common@1 ,, *=plain@2 ", "*=plain@2,stays=common@1,tables=native@1"],
  ])("reads %j and spells it one way: %j", (text, spelled) => {
    expect(ToolsetSelection.parse(text).toString()).toBe(spelled);
    expect(ToolsetSelection.parse(ToolsetSelection.parse(text).toString()).toString()).toBe(spelled);
  });

  it("gives a site its own entry, else the one for every site, else nothing", () => {
    const some = ToolsetSelection.parse("*=plain@2,stays=common@1");
    expect([some.forSite("stays"), some.forSite("air"), some.sites()]).toEqual(["common@1", "plain@2", ["stays"]]);
    const one = ToolsetSelection.of({ stays: "common@1" });
    expect([one.forSite("stays"), one.forSite("air")]).toEqual(["common@1", null]);
  });

  it("knows a selection as asked (a bare name) from one that is whole, and maps one into the other", () => {
    const asked = ToolsetSelection.parse("*=common,stays=plain@1");
    expect(asked.isResolved).toBe(false);
    const whole = asked.map((site, ref) => (ref === "common" ? "common@3" : ref));
    expect([whole.isResolved, whole.toString()]).toEqual([true, "*=common@3,stays=plain@1"]);
  });

  it.each([
    ["", /at least one toolset/],
    ["Common@1", /is not a toolset/],
    ["stays=", /is not a toolset/],
    ["Stays=common@1", /is not a site/],
    ["stays=common@1,stays=native@1", /names stays twice/],
    ["common@1,native@1", /names every site twice/],
  ])("refuses %j", (text, why) => {
    expect(() => ToolsetSelection.parse(text)).toThrow(BadToolsetError);
    expect(() => ToolsetSelection.parse(text)).toThrow(why);
  });
});

describe("the toolset header", () => {
  const secret = "a-gateway-secret-of-some-length";

  it("carries a workspace's toolset signed for that workspace, and nothing for a workspace that named none", () => {
    const headers = toolsetHeaders(secret, "ws_a", "common@1");
    expect(headers).toEqual({ [TOOLSET_HEADER]: "common@1", [TOOLSET_SIG_HEADER]: signToolsetHeader(secret, "ws_a", "common@1") });
    expect(toolsetHeaders(secret, "ws_a", null)).toEqual({});
  });

  it("is read back as the toolset only when signed for this workspace and this toolset", () => {
    const sig = signToolsetHeader(secret, "ws_a", "common@1");
    expect(toolsetFromHeaders(secret, "ws_a", "common@1", sig)).toEqual({ toolset: "common@1" });
    // Neither header: a workspace minted with none, served the site's default.
    expect(toolsetFromHeaders(secret, "ws_a", undefined, undefined)).toEqual({ toolset: null });
    // One thing changed at a time: the workspace, the toolset, the secret, a missing half, a value that is no id.
    expect(toolsetFromHeaders(secret, "ws_b", "common@1", sig)).toBeNull();
    expect(toolsetFromHeaders(secret, "ws_a", "native@1", sig)).toBeNull();
    expect(toolsetFromHeaders("another-secret-of-some-length", "ws_a", "common@1", sig)).toBeNull();
    expect(toolsetFromHeaders(secret, "ws_a", "common@1", undefined)).toBeNull();
    expect(toolsetFromHeaders(secret, "ws_a", undefined, sig)).toBeNull();
    expect(toolsetFromHeaders(secret, "ws_a", "common", signToolsetHeader(secret, "ws_a", "common"))).toBeNull();
  });
});
