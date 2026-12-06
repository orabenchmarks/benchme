import { DOORS, DoorSet, ToolsetSelection, loadConfig } from "@benchme/core";
import { z } from "zod";

const appTargets = z.record(z.string().min(1), z.string().url());

/**
 * Whether `v` is somewhere a page may link: a path on this host ("/leaderboards", never "//elsewhere") or an http(s)
 * address. Nothing else: no other scheme, no white space, no backslash.
 */
export function isLinkTarget(v: string): boolean {
  if (/[\s\\]/.test(v)) return false;
  if (v.startsWith("/")) return !v.startsWith("//");
  try {
    const url = new URL(v);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
  } catch {
    return false;
  }
}

export const configSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  /** Signs the workspace header apps trust; shared with every app. */
  GATEWAY_SECRET: z.string().min(16),
  /** Lifts creation limits for the platform's own runs. */
  OPERATOR_KEY: z.string().min(16),
  /** Signs receipts (finalize, and later the verifier). */
  RECEIPT_SECRET: z.string().min(16),
  /** How the outside reaches this gateway; used to build the urls a workspace returns. */
  PUBLIC_BASE_URL: z.string().url(),
  /** In-cluster base URL harness pods use (defaults to PUBLIC_BASE_URL). */
  INTERNAL_BASE_URL: z.string().url().optional(),
  /** JSON: { warehouse: "http://warehouse:3000", mail: "http://mail:3000", data: "http://data:3000" } */
  APP_TARGETS: z.string().transform((s, ctx) => {
    try {
      return appTargets.parse(JSON.parse(s));
    } catch (e) {
      ctx.addIssue({ code: "custom", message: `APP_TARGETS must be a JSON object of app → url (${(e as Error).message})` });
      return z.NEVER;
    }
  }),
  /**
   * JSON: services fronted at the gateway's ROOT, outside any workspace — { "wallet": "http://wallet:3000" } serves
   * /wallet/* — for a tool a run is configured with before it has a workspace. No workspace header is forwarded.
   */
  SERVICE_TARGETS: z
    .string()
    .default("{}")
    .transform((s, ctx) => {
      try {
        return appTargets.parse(JSON.parse(s));
      } catch (e) {
        ctx.addIssue({ code: "custom", message: `SERVICE_TARGETS must be a JSON object of name → url (${(e as Error).message})` });
        return z.NEVER;
      }
    }),
  /** Apps that receive a seed call on workspace creation (subset of APP_TARGETS keys). */
  SEEDED_APPS: z.string().default("warehouse,mail").transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean)),
  /** Apps exposing an MCP server (subset of APP_TARGETS keys). */
  MCP_APPS: z.string().default("warehouse").transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean)),
  /** Apps exposing an NLWeb /ask endpoint (subset of APP_TARGETS keys). */
  ASK_APPS: z.string().default("").transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean)),
  /** Apps exposing their own WebMCP tools on their pages (subset of APP_TARGETS keys). */
  WEBMCP_APPS: z.string().default("").transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean)),
  /** Apps routed but never advertised: absent from a workspace's urls, the portal, the registry and robots.txt (subset of APP_TARGETS keys). */
  UNLISTED_APPS: z.string().default("").transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean)),
  /**
   * The doors every workspace is served through unless it was created with its own `doors`, shared workspaces
   * included: a comma list of page, rest, mcp and webmcp. Pages are always served and may be left out ("page" alone
   * serves the pages alone); unset serves all four, as every deployment did before doors.
   */
  BENCHME_DOORS: z
    .string()
    .default(DOORS.join(","))
    .transform((s, ctx) => {
      try {
        return DoorSet.parse(s);
      } catch (e) {
        ctx.addIssue({ code: "custom", message: (e as Error).message });
        return z.NEVER;
      }
    }),
  /**
   * The toolsets a workspace's sites serve unless it is created with its own `toolset`, shared workspaces included:
   * one for every site (`common@1`, or `common` for its highest version) or one per site (`stays=common@1`). Unset:
   * every site serves its own tools. It is checked against what the sites publish when a workspace is created, and a
   * workspace keeps what it was created with.
   */
  BENCHME_TOOLSET: z
    .string()
    .optional()
    .transform((s, ctx) => {
      if (s === undefined || s.trim() === "") return null;
      try {
        return ToolsetSelection.parse(s);
      } catch (e) {
        ctx.addIssue({ code: "custom", message: (e as Error).message });
        return z.NEVER;
      }
    }),
  /**
   * Where the scenario pages read the public task lists (`<name>-tasks.json`, nothing else is read from it). Unset:
   * beside the gateway in its image (apps/gateway/tasks, which the image's build fills with those lists alone), else
   * the repository's compose/specs when run from a checkout.
   */
  PUBLIC_TASKS_DIR: z.string().min(1).optional(),
  /**
   * Where the pages' "Leaderboards" link goes: a path on this host ("/leaderboards") or an http(s) address. Unset or
   * blank: the pages have no such link. Anything else fails the gateway at start-up.
   */
  BENCHME_LEADERBOARDS_URL: z
    .string()
    .refine(isLinkTarget, { message: "must be a path on this host (starting with /) or an http(s) URL" })
    .optional(),
  /** Seed used for the shared-<scenario>-<seed> workspace advertised in /robots.txt. */
  SHARED_SEED: z.coerce.number().int().positive().default(20260908),
  WORKSPACE_TTL_SECONDS: z.coerce.number().int().positive().default(86_400),
  WORKSPACE_MAX_TTL_SECONDS: z.coerce.number().int().positive().default(7 * 86_400),
  RATE_CREATE_PER_HOUR: z.coerce.number().int().positive().default(10),
  LOG_LEVEL: z.string().default("info"),
});

export type Config = z.infer<typeof configSchema>;

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return loadConfig(configSchema, env);
}
