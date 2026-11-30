import type { FastifyInstance } from "fastify";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The front page's client bundle as the gateway serves it: its hashed name, its integrity, its bytes. */
export type ClientAsset = { readonly file: string; readonly integrity: string; readonly body: Buffer };
export type ClientAssets = { readonly hero: ClientAsset | null };

/** Where the bundle is built (scripts/build-client.mjs): apps/gateway/dist/client, from src and from dist alike. */
export const defaultClientDir = (): string => fileURLToPath(new URL("../../dist/client/", import.meta.url));

/** The path a bundle is served at: under /assets/, by its hashed name, never anything else. */
export const assetPath = (a: Pick<ClientAsset, "file">): string => `/assets/${a.file}`;

/**
 * The bundle the build left, read once by the name its manifest gives: no manifest (a checkout that never ran the
 * client build) is no bundle, and the page is served whole without it, its pictures still.
 */
export function loadClientAssets(dir: string = defaultClientDir()): ClientAssets {
  try {
    const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { hero?: { file?: unknown; integrity?: unknown } };
    const file = manifest.hero?.file;
    const integrity = manifest.hero?.integrity;
    if (typeof file !== "string" || !/^hero-[0-9a-f]{16}\.js$/.test(file) || typeof integrity !== "string") return { hero: null };
    return { hero: { file, integrity, body: readFileSync(join(dir, file)) } };
  } catch {
    return { hero: null };
  }
}

/** A year: the name changes whenever the bytes do, so a browser keeps it for as long as it likes. */
const IMMUTABLE = "public, max-age=31536000, immutable";

/** The bundle at its one address, and nothing else under /assets/. */
export function registerAssets(app: FastifyInstance, assets: ClientAssets): void {
  const hero = assets.hero;
  if (!hero) return;
  app.get(assetPath(hero), async (_req, reply) => reply.type("text/javascript; charset=utf-8").header("cache-control", IMMUTABLE).send(hero.body));
}
