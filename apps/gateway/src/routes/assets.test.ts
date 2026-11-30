import Fastify from "fastify";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { clientBundle, heroStage, useClientBundle } from "../landing/visual.js";
import { assetPath, loadClientAssets, registerAssets } from "./assets.js";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

/** A built bundle in a directory of its own, as scripts/build-client.mjs leaves one. */
function bundleDir(body = "export const x = 1;\n") {
  const dir = mkdtempSync(join(tmpdir(), "benchme-client-"));
  const hash = createHash("sha256").update(body).digest("hex").slice(0, 16);
  const file = `hero-${hash}.js`;
  writeFileSync(join(dir, file), body);
  const integrity = `sha384-${createHash("sha384").update(body).digest("base64")}`;
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ hero: { file, integrity, bytes: body.length } }));
  return { dir, file, integrity, body };
}

describe("the front page's client bundle", () => {
  it("is served at its one hashed address, as JavaScript, its bytes the build's, kept for a year; nothing else answers under /assets/", async () => {
    const b = bundleDir();
    const assets = loadClientAssets(b.dir);
    expect(assets.hero?.file).toBe(b.file);
    const app = Fastify();
    registerAssets(app, assets);
    const res = await app.inject(`/assets/${b.file}`);
    expect([res.statusCode, res.headers["content-type"], res.headers["cache-control"], res.body]).toEqual([200, "text/javascript; charset=utf-8", "public, max-age=31536000, immutable", b.body]);
    // Its name is its content's: the bytes served hash to the name they are served at.
    expect(`hero-${createHash("sha256").update(res.rawPayload).digest("hex").slice(0, 16)}.js`).toBe(b.file);
    for (const url of ["/assets/", "/assets/manifest.json", "/assets/hero-0000000000000000.js", `/assets/${b.file}x`, "/assets/../package.json"]) expect([url, (await app.inject(url)).statusCode]).toEqual([url, 404]);
    await app.close();
  });

  it("is none where the build left none, or left a manifest that names anything but a hashed bundle: the page then keeps its pictures still", () => {
    expect(loadClientAssets(mkdtempSync(join(tmpdir(), "benchme-client-")))).toEqual({ hero: null });
    const dir = mkdtempSync(join(tmpdir(), "benchme-client-"));
    writeFileSync(join(dir, "manifest.json"), JSON.stringify({ hero: { file: "../../package.json", integrity: "x" } }));
    expect(loadClientAssets(dir)).toEqual({ hero: null });
  });

  it("is named by the hero's figure, exactly that file with its integrity, once; and the figure is whole without it", () => {
    const b = bundleDir();
    const before = clientBundle();
    try {
      useClientBundle({ src: assetPath({ file: b.file }), integrity: b.integrity });
      const fig = heroStage([], ["Pages"], { id: "ws_3f9c2a71b0d4", seed: 4242 });
      expect(fig.match(/<script\b[^>]*\bsrc="[^"]*"[^>]*>/g)).toEqual([`<script type="module" src="/assets/${b.file}" integrity="${b.integrity}">`]);
      useClientBundle(null);
      const still = heroStage([], ["Pages"], { id: "ws_3f9c2a71b0d4", seed: 4242 });
      expect(still).not.toMatch(/<script\b[^>]*\bsrc=/);
      expect(still).toContain('<svg class="hero-poster"');
    } finally {
      useClientBundle(before);
    }
  });

  it("is built by the gateway's build and by the image's, from the sources alone", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "apps/gateway/package.json"), "utf8")) as { scripts: Record<string, string>; devDependencies: Record<string, string> };
    expect(pkg.scripts.build).toBe("tsc -b && node scripts/build-client.mjs");
    for (const dep of ["vgpu", "@vgpu/wgsl", "motion", "esbuild"]) expect([dep, /^\d+\.\d+\.\d+$/.test(pkg.devDependencies[dep] ?? "")]).toEqual([dep, true]);
    const root = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(root.scripts.build).toContain("npm run build:client --workspace @benchme/gateway");
    const dockerfile = readFileSync(join(ROOT, "docker/app.Dockerfile"), "utf8");
    expect(dockerfile).toMatch(/npx tsc -b tsconfig\.build\.json \\\n && node apps\/gateway\/scripts\/build-client\.mjs \\\n/);
  });
});
