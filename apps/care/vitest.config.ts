import { defineConfig } from "vitest/config";
// Seeding a workspace hashes 32 personas' passwords and takes a second or two, longer when the whole repository's
// suites share the machine: a test that seeds one or two of its own gets the time for it.
export default defineConfig({ test: { include: ["src/**/*.test.ts"], environment: "node", fileParallelism: false, testTimeout: 30_000, hookTimeout: 60_000 } });
