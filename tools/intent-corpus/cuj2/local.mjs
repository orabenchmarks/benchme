/**
 * cuj-v2's corpus for benchme on one machine: compose/specs/cuj2-corpus.local.json is cuj2-corpus.json, record for
 * record and keys included, with every `{{base}}` in every string filled by the shared cuj-v2 workspace of the stack
 * of cuj-v2 alone (compose.cuj-v2.yaml), `<its address>/w/shared-cuj-v2-<seed>`. It is for a platform that cannot
 * fill `{{base}}` itself; one that serves the sites elsewhere fills it from cuj2-corpus.json.
 *
 * The address is the stack's own: the default its gateway's PUBLIC_BASE_URL takes in the compose file, read from
 * there, so the stack and the corpus cannot name two places.
 *
 *   stackAddress(composeFile)               → "http://127.0.0.1:8080"
 *   sharedWorkspace(address, scenario, seed) → "http://127.0.0.1:8080/w/shared-cuj-v2-4242"
 *   fillBase(value, base)                    → value with every {{base}} of every string replaced
 */
import { readFileSync } from "node:fs";
import { BASE } from "./context.mjs";

const PUBLIC_URL = /^\s*PUBLIC_BASE_URL:\s*\$\{BENCHME_PUBLIC_URL:-([^}\s]+)\}\s*$/gm;

/** The address a compose file's gateway serves at when BENCHME_PUBLIC_URL is not set: the default its PUBLIC_BASE_URL gives. */
export function stackAddress(composeFile) {
  const found = [...readFileSync(composeFile, "utf8").matchAll(PUBLIC_URL)].map((m) => m[1]);
  if (found.length !== 1) throw new Error(`${composeFile}: expected one "PUBLIC_BASE_URL: \${BENCHME_PUBLIC_URL:-<address>}", found ${found.length}`);
  return found[0].replace(/\/+$/, "");
}

/** A scenario's shared workspace at a seed, as the gateway resolves `shared-<scenario>-<seed>`: one workspace at a fixed address. */
export const sharedWorkspace = (address, scenario, seed) => `${address}/w/shared-${scenario}-${seed}`;

/** `value` with every `{{base}}` in every string of it replaced by `base`, however deep; nothing else changes. */
export function fillBase(value, base) {
  if (typeof value === "string") return value.split(BASE).join(base);
  if (Array.isArray(value)) return value.map((v) => fillBase(v, base));
  if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fillBase(v, base)]));
  return value;
}
