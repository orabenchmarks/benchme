import type { FastifyInstance } from "fastify";
import type { ServedFile } from "../landing/page-files.js";

/** A day: a picture's address carries its version, and a typeface changes with a release. */
const FILE_CACHE = "public, max-age=86400";

/**
 * The typefaces and pictures of benchme's own pages (landing/page-files.ts), one route a file at its exact path, as
 * the icons are: nothing else under /brand/ has an address.
 */
export function registerPageFiles(app: FastifyInstance, files: readonly ServedFile[]): void {
  for (const f of files) {
    app.get(f.path, async (_req, reply) => reply.type(f.type).header("cache-control", FILE_CACHE).send(f.body));
  }
}
