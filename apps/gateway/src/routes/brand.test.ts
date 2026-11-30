import { DoorSet } from "@benchme/core";
import { scenarios } from "@benchme/scenarios";
import Fastify from "fastify";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND_ICONS } from "../landing/brand.js";
import { BASE, PUBLIC_LISTS, ROOT, deployment, serviceFor } from "../landing/testing.js";
import { defaultBrandDir, loadBrandIcons, registerBrand } from "./brand.js";
import { registerPortal } from "./portal.js";

const BRAND_DIR = join(ROOT, "apps/gateway/brand");

describe("benchme's icons", () => {
  /** The gateway's own pages and its icons, as it mounts them; no database is reached. */
  async function gateway() {
    const app = Fastify();
    const apps = deployment();
    registerBrand(app, loadBrandIcons());
    registerPortal(app, { apps, scenarios, service: serviceFor(apps, DoorSet.ALL), publicBaseUrl: BASE, doors: DoorSet.ALL, lists: PUBLIC_LISTS });
    await app.ready();
    return app;
  }

  it("are ora's: the ring on its cream plate as the SVG, and ora's own .ico and touch icon as they came", () => {
    expect(readFileSync(join(BRAND_DIR, "favicon.svg"), "utf8").trim()).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#F9F7F2"/><circle cx="16" cy="16" r="8.5" fill="none" stroke="#1A1A1A" stroke-width="4.5"/></svg>',
    );
    const ico = readFileSync(join(BRAND_DIR, "favicon.ico"));
    // An .ico holding three pictures: 16, 32 and 48 pixels.
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 3]);
    expect([0, 1, 2].map((n) => ico.readUInt8(6 + 16 * n))).toEqual([16, 32, 48]);
    const png = readFileSync(join(BRAND_DIR, "apple-touch-icon.png"));
    expect(png.subarray(0, 8).toString("latin1")).toBe("\x89PNG\r\n\x1a\n");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180]);
  });

  it("each answer at its own address under /brand/, as what it is, the repository's file byte for byte", async () => {
    const app = await gateway();
    expect(BRAND_ICONS.map((i) => [i.path, i.type])).toEqual([
      ["/brand/favicon.ico", "image/x-icon"],
      ["/brand/favicon.svg", "image/svg+xml"],
      ["/brand/apple-touch-icon.png", "image/png"],
    ]);
    for (const icon of BRAND_ICONS) {
      const res = await app.inject(icon.path);
      expect([icon.path, res.statusCode, res.headers["content-type"], res.headers["cache-control"]]).toEqual([icon.path, 200, icon.type, "public, max-age=86400"]);
      expect([icon.path, res.rawPayload.equals(readFileSync(join(BRAND_DIR, icon.file)))]).toEqual([icon.path, true]);
    }
    await app.close();
  });

  it("are linked from every page the gateway renders, each from this origin, and every link answers", async () => {
    const app = await gateway();
    const urls: [string, number][] = [["/", 200], ["/?q=hotels", 200], ["/scenarios/cuj-v1", 200], ["/scenarios/cuj-v1?level=hard", 200], ["/scenarios/no-such-v9", 404], ["/registry", 200], ["/w/ws_000000000000", 404]];
    for (const [url, status] of urls) {
      const res = await app.inject(url);
      expect([url, res.statusCode, String(res.headers["content-type"]).startsWith("text/html")]).toEqual([url, status, true]);
      // Its only links: the three icons, in the order a browser weighs them.
      const links = res.body.match(/<link\b[^>]*>/g) ?? [];
      expect([url, links]).toEqual([url, ['<link rel="icon" href="/brand/favicon.ico" sizes="32x32">', '<link rel="icon" href="/brand/favicon.svg" type="image/svg+xml">', '<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">']]);
      expect(res.body.indexOf("<link")).toBeLessThan(res.body.indexOf("</head>"));
      for (const link of links) {
        const href = link.match(/href="([^"]*)"/)?.[1] ?? "";
        expect([url, href, /^\/brand\/[a-z0-9.-]+$/.test(href)]).toEqual([url, href, true]);
        expect([url, href, (await app.inject(href)).statusCode]).toEqual([url, href, 200]);
      }
    }
    await app.close();
  });

  it("are all that is served: no icon at the root for a site's page to fall back on, no other file of the directory, no way out of it", async () => {
    const app = await gateway();
    const tries = [
      // A browser asks the root for these when a page names no icon: a site's page under /w/ must not get benchme's.
      "/favicon.ico",
      "/favicon.svg",
      "/apple-touch-icon.png",
      "/apple-touch-icon-precomposed.png",
      "/brand",
      "/brand/",
      "/brand/ora-logo-black.svg",
      "/brand/ora-logo-white.svg",
      "/brand/favicon.svg/",
      "/brand/FAVICON.SVG",
      "/brand/../package.json",
      "/brand/..%2Fpackage.json",
      "/brand/%2e%2e/package.json",
      "/brand/favicon.svg%00.json",
      "/apps/gateway/brand/favicon.svg",
    ];
    for (const url of tries) expect([url, (await app.inject(url)).statusCode]).toEqual([url, 404]);
    await app.close();
  });

  it("are read by name when the gateway starts: a missing one fails there, and a file beside them is never read", () => {
    const dir = mkdtempSync(join(tmpdir(), "benchme-brand-"));
    for (const icon of BRAND_ICONS.slice(0, 2)) writeFileSync(join(dir, icon.file), "x");
    expect(() => loadBrandIcons(dir)).toThrow(/apple-touch-icon\.png/);
    writeFileSync(join(dir, "apple-touch-icon.png"), "x");
    writeFileSync(join(dir, "secret.json"), "{}");
    expect(loadBrandIcons(dir).map((i) => [i.path, i.type, i.body.toString()])).toEqual(BRAND_ICONS.map((i) => [i.path, i.type, "x"]));
    // Where they are read from by default: the gateway's own brand directory, beside src and dist alike.
    expect(resolve(defaultBrandDir())).toBe(resolve(BRAND_DIR));
  });
});

describe("the image", () => {
  it("carries the icons beside the gateway: the apps are copied whole, and nothing keeps an icon out of the build", () => {
    const dockerfile = readFileSync(join(ROOT, "docker/app.Dockerfile"), "utf8");
    expect(dockerfile).toMatch(/^COPY apps \.\/apps$/m);
    expect(dockerfile).toMatch(/^COPY --from=build --chown=1001:1001 \/app\/apps\/\$\{APP\} \.\/apps\/\$\{APP\}$/m);
    const ignored = readFileSync(join(ROOT, ".dockerignore"), "utf8").split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
    expect(ignored.filter((rule) => /brand|\.(ico|png|svg)$|^(\*\*\/)?\*$|^apps(\/gateway)?\/?$/.test(rule))).toEqual([]);
  });
});
