import type { FastifyInstance, FastifyReply } from "fastify";
import { createReadStream, readdirSync, readFileSync } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** packages/site-ui/public: one level up from this module, in src and in dist alike. */
export const KIT_PUBLIC_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "public");

/** What the asset route serves, by extension. Anything else under a public directory (a photo manifest, notes) is never served. */
const TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

/**
 * The file under `root` an asset path names, or null when it may not be served: an unknown type, a photo manifest
 * (provenance stays in the repository), a dotfile, a backslash, a NUL, an absolute path or any "." / ".." segment,
 * so nothing outside `root`. Whether it exists is the caller's to check.
 */
export function resolveAsset(root: string, rel: string): string | null {
  if (!rel || rel.includes("\0") || rel.includes("\\") || rel.startsWith("/")) return null;
  const parts = rel.split("/");
  if (parts.some((p) => p === "" || p.startsWith("."))) return null;
  if (basename(rel).toLowerCase() === "manifest.json") return null;
  if (!TYPES[extname(rel).toLowerCase()]) return null;
  const abs = resolve(root, ...parts);
  return abs.startsWith(root + sep) ? abs : null;
}

/** Every file of one kind in a kit directory, in name order, as one text: the parts are numbered so the order is theirs to say. */
export function bundle(dir: string, ext: ".css" | ".js"): string {
  return readdirSync(dir)
    .filter((f) => f.endsWith(ext))
    .sort()
    .map((f) => `/* ${f} */\n${readFileSync(join(dir, f), "utf8")}`)
    .join("\n");
}

async function servable(root: string, file: string): Promise<{ path: string; size: number; mtime: Date } | null> {
  try {
    const [realRoot, real] = await Promise.all([realpath(root), realpath(file)]);
    // A symlink may not lead out of the directory it is served from.
    if (!real.startsWith(realRoot + sep)) return null;
    const st = await stat(real);
    return st.isFile() ? { path: real, size: st.size, mtime: st.mtime } : null;
  } catch {
    return null;
  }
}

const notFound = (reply: FastifyReply) => reply.code(404).type("text/plain; charset=utf-8").send("Not found");

export type SiteAssetsOptions = {
  /** The app's own public directory: its stylesheet, its photographs. Served at /assets/<path>. */
  publicDir: string;
};

/**
 * A site's static files, all its own (nothing a page loads comes from elsewhere):
 *
 * - `/assets/kit/kit.css` and `/assets/kit/kit.js`: the kit's stylesheets and scripts, each set joined into one
 *   file in name order when the app starts, so a page makes one request for each;
 * - `/assets/kit/fonts/<file>`: the bundled typefaces;
 * - `/assets/<path>`: the app's own files.
 *
 * Cacheable for an hour; pages add the boot's version to the stylesheet and script URLs.
 */
export function registerSiteAssets(app: FastifyInstance, opts: SiteAssetsOptions): void {
  const bundles: Readonly<Record<string, { type: string; body: string }>> = {
    "kit.css": { type: TYPES[".css"] as string, body: bundle(join(KIT_PUBLIC_DIR, "css"), ".css") },
    "kit.js": { type: TYPES[".js"] as string, body: bundle(join(KIT_PUBLIC_DIR, "js"), ".js") },
  };
  const send = async (reply: FastifyReply, root: string, rel: string) => {
    const file = resolveAsset(root, rel);
    const found = file ? await servable(root, file) : null;
    if (!file || !found) return notFound(reply);
    return reply
      .header("cache-control", "public, max-age=3600")
      .header("last-modified", found.mtime.toUTCString())
      .header("content-length", found.size)
      .type(TYPES[extname(file).toLowerCase()] as string)
      .send(createReadStream(found.path));
  };
  app.get<{ Params: { file: string } }>("/assets/kit/:file", async (req, reply) => {
    const bundled = bundles[req.params.file];
    if (!bundled) return notFound(reply);
    return reply.header("cache-control", "public, max-age=3600").type(bundled.type).send(bundled.body);
  });
  app.get<{ Params: { file: string } }>("/assets/kit/fonts/:file", (req, reply) => send(reply, join(KIT_PUBLIC_DIR, "fonts"), req.params.file));
  app.get<{ Params: { "*": string } }>("/assets/*", (req, reply) => send(reply, opts.publicDir, req.params["*"] ?? ""));
}
