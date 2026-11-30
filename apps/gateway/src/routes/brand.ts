import type { FastifyInstance } from "fastify";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND_ICONS, type BrandIcon } from "../landing/brand.js";

/** An icon as it is served: where, as what, and its bytes. */
export type ServedIcon = Pick<BrandIcon, "path" | "type"> & { body: Buffer };

/** Where the icons' files are: apps/gateway/brand, beside src in a checkout and beside dist in the image alike. */
export const defaultBrandDir = (): string => fileURLToPath(new URL("../../brand/", import.meta.url));

/**
 * The icons, read once from `dir`, each by its own name: BRAND_ICONS says which files there are, and no other file
 * of the directory is ever read. A missing one fails here, when the gateway starts, not on a page.
 */
export function loadBrandIcons(dir: string = defaultBrandDir(), icons: readonly BrandIcon[] = BRAND_ICONS): ServedIcon[] {
  return icons.map((i) => ({ path: i.path, type: i.type, body: readFileSync(join(dir, i.file)) }));
}

/** A day: the icons change with a release, and a browser asks again after one. */
const ICON_CACHE = "public, max-age=86400";

/**
 * The icons of benchme's own pages, served by the gateway itself: one route an icon, at its exact path, so nothing
 * else under /brand/ (or of the directory the files are in) has an address.
 */
export function registerBrand(app: FastifyInstance, icons: readonly ServedIcon[]): void {
  for (const icon of icons) {
    app.get(icon.path, async (_req, reply) => reply.type(icon.type).header("cache-control", ICON_CACHE).send(icon.body));
  }
}
