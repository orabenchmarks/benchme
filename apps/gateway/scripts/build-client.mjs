#!/usr/bin/env node
/**
 * The front page's client bundle: apps/gateway/client/hero.ts and everything it imports (Motion, vgpu, the field
 * shaders, prepared here at build time so the browser never parses WGSL) as ONE minified ES module, named by its
 * content hash, in apps/gateway/dist/client, beside a manifest the gateway reads when it starts: it serves that file
 * and no other, and the front page names it. Nothing in it is fetched from anywhere else.
 *
 *   node apps/gateway/scripts/build-client.mjs            (the gateway's build runs it after tsc)
 *
 * The licences of what the bundle carries are appended to it as one comment.
 */
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { prepareShader } from "@vgpu/wgsl/prepare";
import { resolveShader } from "@vgpu/wgsl/runtime";

// The shaders are checked by the browser when it builds their pipelines; a build machine has no GPU to check them on.
process.env.VGPU_VALIDATE ??= "off";

const HERE = dirname(fileURLToPath(import.meta.url));
export const CLIENT_DIR = join(HERE, "..", "client");
export const DEFAULT_OUT = join(HERE, "..", "dist", "client");
const ROOT = join(HERE, "..", "..", "..");

/** A `.wgsl` import, prepared now: its import graph resolved, its reflection taken, as a plain object. */
export const wgslPlugin = {
  name: "wgsl",
  setup(b) {
    b.onLoad({ filter: /\.wgsl$/ }, async (args) => {
      const resolved = await resolveShader({ entry: args.path });
      const prepared = prepareShader(resolved, args.path);
      return { contents: `export default ${JSON.stringify(prepared)};`, loader: "js", watchFiles: [args.path] };
    });
  },
};

/** The packages a bundle carries, from esbuild's metafile, each with its licence text. */
function licencesOf(metafile) {
  const pkgs = new Map();
  for (const input of Object.keys(metafile.inputs)) {
    const at = input.lastIndexOf(`node_modules/`);
    if (at === -1) continue;
    const rest = input.slice(at + "node_modules/".length).split("/");
    const name = rest[0].startsWith("@") ? `${rest[0]}/${rest[1]}` : rest[0];
    const dir = join(ROOT, input.slice(0, at), "node_modules", name);
    if (pkgs.has(name) || !existsSync(join(dir, "package.json"))) continue;
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const file = ["LICENSE", "LICENSE.md", "LICENSE.txt", "license"].map((f) => join(dir, f)).find((f) => existsSync(f));
    pkgs.set(name, { name, version: pkg.version, license: pkg.license, text: file ? readFileSync(file, "utf8").trim() : null });
  }
  return [...pkgs.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function licenceComment(pkgs) {
  const lines = ["/*! The front page's client bundle carries:"];
  for (const p of pkgs) lines.push(` *   ${p.name} ${p.version} (${p.license})`);
  const seen = new Set();
  for (const p of pkgs) {
    if (!p.text || seen.has(p.text)) continue;
    seen.add(p.text);
    lines.push(" *", ` * ${pkgs.filter((q) => q.text === p.text).map((q) => q.name).join(", ")}:`, ...p.text.split("\n").map((l) => ` * ${l.replaceAll("*/", "* /")}`));
  }
  lines.push(" */");
  return lines.join("\n");
}

/** Build the bundle into `outDir` (emptied first): its file, its integrity, its size, and what it carries. */
export async function buildClient({ outDir = DEFAULT_OUT, minify = true } = {}) {
  const result = await build({
    entryPoints: [join(CLIENT_DIR, "hero.ts")],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["chrome113", "edge113", "firefox121", "safari16.4"],
    minify,
    write: false,
    metafile: true,
    legalComments: "none",
    plugins: [wgslPlugin],
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "silent",
  });
  const pkgs = licencesOf(result.metafile);
  const body = Buffer.concat([Buffer.from(result.outputFiles[0].contents), Buffer.from(`\n${licenceComment(pkgs)}\n`)]);
  const hash = createHash("sha256").update(body).digest("hex").slice(0, 16);
  const file = `hero-${hash}.js`;
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, file), body);
  const integrity = `sha384-${createHash("sha384").update(body).digest("base64")}`;
  const manifest = { hero: { file, integrity, bytes: body.length, gzip: gzipSync(body).length } };
  writeFileSync(join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return { ...manifest.hero, packages: pkgs.map((p) => `${p.name}@${p.version} ${p.license}`), inputs: Object.keys(result.metafile.inputs).map((i) => relative(ROOT, join(ROOT, i)).split(sep).join("/")) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = await buildClient();
  console.log(`client bundle: ${r.file}, ${r.bytes} bytes (${r.gzip} gzipped)`);
}
