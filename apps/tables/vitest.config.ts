import { defineConfig } from "vitest/config";

// Each file seeds a workspace of sixty restaurants and thirty-two accounts (and some seed a second): with the whole
// repository's suites running beside it, that can take longer than vitest's five seconds, so the limits are set wide.
export default defineConfig({ test: { include: ["src/**/*.test.ts"], environment: "node", fileParallelism: false, testTimeout: 60_000, hookTimeout: 120_000 } });
