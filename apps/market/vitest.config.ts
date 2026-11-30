import { defineConfig } from "vitest/config";
// Seeding a workspace hashes 32 accounts' passwords: about a second alone, several under the whole suite's load. A
// test that seeds two, and the hooks that seed one, are given the time.
export default defineConfig({ test: { include: ["src/**/*.test.ts"], environment: "node", fileParallelism: false, testTimeout: 30_000, hookTimeout: 60_000 } });
