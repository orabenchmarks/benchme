import { defineConfig } from "vitest/config";
// Tests here generate the whole cuj-v2 scenario (six sites: seconds of work, more on a loaded machine), as the site apps' own configs allow for.
export default defineConfig({ test: { include: ["src/**/*.test.ts", "client/**/*.test.ts"], environment: "node", testTimeout: 30_000, hookTimeout: 60_000, fileParallelism: false } });
