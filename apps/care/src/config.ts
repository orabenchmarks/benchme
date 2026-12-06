import { loadConfig } from "@benchme/core";
import { toolsetsConfigShape } from "@benchme/site-kit";
import { z } from "zod";

export const configSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  GATEWAY_SECRET: z.string().min(16),
  MAIL_URL: z.string().url(),
  MAIL_INTERNAL_SECRET: z.string().min(16),
  SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(8 * 3600),
  LOG_LEVEL: z.string().default("info"),
  // The deployment's directory of toolsets kept as files (BENCHME_TOOLSETS_DIR), when it has one.
  ...toolsetsConfigShape(),
});
export type Config = z.infer<typeof configSchema>;
export const readConfig = (env: NodeJS.ProcessEnv = process.env): Config => loadConfig(configSchema, env);
