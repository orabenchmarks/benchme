import Fastify from "fastify";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FONT_FACES, FONT_FILES, defaultFontsDir, defaultPicturesDir, loadPageFiles, manifestSchema, pictureKey } from "../landing/page-files.js";
import { ROOT } from "../landing/testing.js";
import { registerPageFiles } from "./page-files.js";

const FONTS_DIR = join(ROOT, "packages/site-ui/public/fonts");
const PICTURES_DIR = join(ROOT, "apps/gateway/brand/sites");

async function gateway(files = loadPageFiles()) {
  const app = Fastify();
  registerPageFiles(app, files.files);
  await app.ready();
  return app;
}

describe("the pages' typefaces", () => {
  it("are the repository's own, served from this origin as what they are, byte for byte", async () => {
    const app = await gateway();
    expect(FONT_FILES.map((f) => [f.family, f.path])).toEqual([
      ["Inter", "/brand/fonts/inter.woff2"],
      ["JetBrains Mono", "/brand/fonts/jetbrains-mono.woff2"],
    ]);
    for (const f of FONT_FILES) {
      const res = await app.inject(f.path);
      expect([f.path, res.statusCode, res.headers["content-type"], res.headers["cache-control"]]).toEqual([f.path, 200, "font/woff2", "public, max-age=86400"]);
      expect([f.path, res.rawPayload.equals(readFileSync(join(FONTS_DIR, f.file)))]).toEqual([f.path, true]);
      // Under the licence the kit's font directory records for each.
      expect(readFileSync(join(FONTS_DIR, "LICENSES.md"), "utf8")).toContain(`\`${f.file}\` | ${f.family} |`);
    }
    // Each declared once, never blocking the text, from this origin.
    expect(FONT_FACES.match(/@font-face\{/g)).toHaveLength(FONT_FILES.length);
    expect(FONT_FACES.match(/font-display:swap/g)).toHaveLength(FONT_FILES.length);
    expect([...FONT_FACES.matchAll(/url\(([^)]*)\)/g)].map((m) => m[1])).toEqual(FONT_FILES.map((f) => f.path));
    expect(resolve(defaultFontsDir())).toBe(resolve(FONTS_DIR));
    await app.close();
  });
});

describe("the pictures of the sites", () => {
  const manifest = manifestSchema.parse(JSON.parse(readFileSync(join(PICTURES_DIR, "manifest.json"), "utf8")));

  it("are each a WebP its manifest lists, served from this origin as what it is, its address carrying its version", async () => {
    const files = loadPageFiles();
    const app = await gateway(files);
    expect(manifest.pictures.length).toBeGreaterThan(0);
    for (const p of manifest.pictures) {
      const body = readFileSync(join(PICTURES_DIR, p.file));
      expect([p.file, body.subarray(0, 4).toString("latin1"), body.subarray(8, 12).toString("latin1")]).toEqual([p.file, "RIFF", "WEBP"]);
      const picture = files.pictures.get(pictureKey(p.site, p.view));
      expect(picture?.src).toMatch(new RegExp(`^/brand/sites/${p.file.replace(".", "\\.")}\\?v=[0-9a-f]{12}$`));
      expect([picture?.width, picture?.height]).toEqual([p.width, p.height]);
      const res = await app.inject(picture?.src ?? "");
      expect([p.file, res.statusCode, res.headers["content-type"], res.rawPayload.equals(body)]).toEqual([p.file, 200, "image/webp", true]);
    }
    expect(resolve(defaultPicturesDir())).toBe(resolve(PICTURES_DIR));
    await app.close();
  });

  it("are all that is served: not the manifest, not the licences, no other file, no way out of the directory", async () => {
    const app = await gateway();
    for (const url of ["/brand/sites/manifest.json", "/brand/sites/", "/brand/fonts/", "/brand/fonts/LICENSES.md", "/brand/fonts/inter.ttf", "/brand/sites/../favicon.svg", "/brand/sites/..%2F..%2Fpackage.json", "/brand/fonts/%2e%2e/LICENSES.md"]) {
      expect([url, (await app.inject(url)).statusCode]).toEqual([url, 404]);
    }
    await app.close();
  });

  it("are read when the gateway starts: a listed picture that is missing fails there, no manifest is no pictures", () => {
    const dir = mkdtempSync(join(tmpdir(), "benchme-pictures-"));
    expect(loadPageFiles({ picturesDir: dir }).pictures.size).toBe(0);
    writeFileSync(join(dir, "manifest.json"), JSON.stringify({ pictures: [{ site: "stays", view: "home", file: "stays.webp", width: 4, height: 3, page: "/" }] }));
    expect(() => loadPageFiles({ picturesDir: dir })).toThrow(/stays\.webp/);
    copyFileSync(join(PICTURES_DIR, manifest.pictures[0]?.file ?? ""), join(dir, "stays.webp"));
    expect([...loadPageFiles({ picturesDir: dir }).pictures.keys()]).toEqual(["stays"]);
    // A manifest that names a file outside the directory, or anything but a WebP, is refused.
    writeFileSync(join(dir, "manifest.json"), JSON.stringify({ pictures: [{ site: "stays", view: "home", file: "../stays.webp", width: 4, height: 3, page: "/" }] }));
    expect(() => loadPageFiles({ picturesDir: dir })).toThrow();
    const fonts = mkdtempSync(join(tmpdir(), "benchme-fonts-"));
    expect(() => loadPageFiles({ fontsDir: fonts, picturesDir: dir })).toThrow(/inter\.woff2/);
  });
});

describe("the image", () => {
  it("carries the typefaces and the pictures beside the gateway: the packages and the app are copied whole", () => {
    const dockerfile = readFileSync(join(ROOT, "docker/app.Dockerfile"), "utf8");
    expect(dockerfile).toMatch(/^COPY packages \.\/packages$/m);
    expect(dockerfile).toMatch(/^COPY --from=build --chown=1001:1001 \/app\/packages \.\/packages$/m);
    expect(dockerfile).toMatch(/^COPY --from=build --chown=1001:1001 \/app\/apps\/\$\{APP\} \.\/apps\/\$\{APP\}$/m);
    const ignored = readFileSync(join(ROOT, ".dockerignore"), "utf8").split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
    expect(ignored.filter((rule) => /fonts|sites|brand|public|\.(woff2|webp)$|^packages\/?$/.test(rule))).toEqual([]);
  });
});
