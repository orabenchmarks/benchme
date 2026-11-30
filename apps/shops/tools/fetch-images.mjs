#!/usr/bin/env node
/**
 * fetch-images — CC0 / public-domain photographs for one store, bundled with the app, never hot-linked.
 *
 *   node apps/shops/tools/fetch-images.mjs <store> [--only file1,file2] [--budget N]
 *
 * The stores' own door to tools/fetch-images.mjs, which does the work for every app: this is
 * `node tools/fetch-images.mjs shops <store> …`, kept so the command the stores have always used still
 * runs. apps/shops/tools/images/<store>.json lists the photographs, apps/shops/public/img/<store>/ gets
 * them and their manifest.json; the list's fields, the licenses taken, the machine-wide cache and the
 * Openverse budget are described at the top of that file.
 *
 * Prints one line per entry (ok / failed, license, title); exits 1 if any entry failed, 2 on bad input.
 */
import { pathToFileURL } from "node:url";
import { fetchList, parseArgs } from "../../../tools/fetch-images.mjs";

export { USER_AGENT, commonsHits, mergeManifest, normaliseLicense, openverseHits, plain, search, searchUrl, toJpeg } from "../../../tools/fetch-images.mjs";

export async function main(argv = process.argv.slice(2), deps) {
  const args = parseArgs(["shops", ...argv]);
  if (args?.mode !== "fetch" || !args.set) {
    console.error("usage: node apps/shops/tools/fetch-images.mjs <store> [--only file1,file2] [--budget N]");
    return 2;
  }
  return fetchList(args, deps);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main();
