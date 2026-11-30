/**
 * The files benchme's own pages load besides their icons, each served by the gateway itself under /brand/: the two
 * typefaces the pages are set in, and the pictures of the current benchmark's sites. Nothing is fetched from another
 * host.
 *
 * The typefaces are the repository's own (packages/site-ui/public/fonts, the latin subset of each variable font, under
 * the SIL Open Font License 1.1: see the LICENSES.md beside them): Inter for the text, JetBrains Mono for what is
 * copied or read as an identifier. The pictures are each site's front page as a person sees it, taken by
 * `tools/landing-shots.mjs` into apps/gateway/brand/sites, which lists them in its manifest.json; run it again to take
 * them again. A site with no picture there is shown without one.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

/** A file as it is served: where, as what, and its bytes. */
export type ServedFile = { path: string; type: string; body: Buffer };

/** A picture of a site's page, as the front page shows it: its address here (with its version), its size, what it shows. */
export type SitePicture = { site: string; view: string; src: string; width: number; height: number };

export type PageFiles = {
  files: readonly ServedFile[];
  /** The pictures, a site's front page under its key; another view of a site under `<key>/<view>`. */
  pictures: ReadonlyMap<string, SitePicture>;
};

/** The typefaces, each a file of the repository's font directory served at `path`. The style names the same paths. */
export const FONT_FILES = [
  { family: "Inter", file: "inter.woff2", weight: "100 900", path: "/brand/fonts/inter.woff2" },
  { family: "JetBrains Mono", file: "jetbrains-mono.woff2", weight: "100 800", path: "/brand/fonts/jetbrains-mono.woff2" },
] as const;

/** The @font-face rules for FONT_FILES: shown in the fallback while a file loads, never blocking the text. */
export const FONT_FACES = FONT_FILES.map((f) => `@font-face{font-family:"${f.family}";font-style:normal;font-weight:${f.weight};font-display:swap;src:url(${f.path}) format("woff2")}`).join("\n");

/** Where the typefaces are: the repository's site kit, beside src and dist alike, in a checkout and in the image. */
export const defaultFontsDir = (): string => fileURLToPath(new URL("../../../../packages/site-ui/public/fonts/", import.meta.url));

/** Where the pictures are: apps/gateway/brand/sites, which the image carries with the rest of the app. */
export const defaultPicturesDir = (): string => fileURLToPath(new URL("../../brand/sites/", import.meta.url));

/** The path a picture is served at, and its key in `pictures`. */
export const picturePath = (file: string): string => `/brand/sites/${file}`;
export const pictureKey = (site: string, view: string): string => (view === "home" ? site : `${site}/${view}`);

const NAME = /^[a-z][a-z0-9-]*$/;
/** The manifest the capture writes: one entry a picture. */
export const manifestSchema = z.object({
  pictures: z.array(
    z.object({
      site: z.string().regex(NAME),
      view: z.string().regex(NAME),
      file: z.string().regex(/^[a-z][a-z0-9-]*\.webp$/),
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      /** The page of the site it shows, as a path under the site's address. */
      page: z.string().startsWith("/"),
    }),
  ),
});
export type PictureManifest = z.infer<typeof manifestSchema>;

/** A short version of some bytes, for an address that changes whenever they do. */
const version = (body: Buffer): string => createHash("sha256").update(body).digest("hex").slice(0, 12);

/**
 * The files, read once when the gateway starts: a typeface that is missing fails there, as does a picture its
 * manifest lists; no manifest is no pictures. No other file of either directory is ever read.
 */
export function loadPageFiles(o: { fontsDir?: string; picturesDir?: string } = {}): PageFiles {
  const fontsDir = o.fontsDir ?? defaultFontsDir();
  const picturesDir = o.picturesDir ?? defaultPicturesDir();
  const files: ServedFile[] = FONT_FILES.map((f) => ({ path: f.path, type: "font/woff2", body: readFileSync(join(fontsDir, f.file)) }));
  const pictures = new Map<string, SitePicture>();
  const manifestFile = join(picturesDir, "manifest.json");
  if (existsSync(manifestFile)) {
    const manifest = manifestSchema.parse(JSON.parse(readFileSync(manifestFile, "utf8")));
    for (const p of manifest.pictures) {
      const body = readFileSync(join(picturesDir, p.file));
      files.push({ path: picturePath(p.file), type: "image/webp", body });
      pictures.set(pictureKey(p.site, p.view), { site: p.site, view: p.view, src: `${picturePath(p.file)}?v=${version(body)}`, width: p.width, height: p.height });
    }
  }
  return { files, pictures };
}

/** No files: a page set in the fallback fonts, with no pictures. */
export const NO_PAGE_FILES: PageFiles = { files: [], pictures: new Map() };
