import { defineConfig } from "vitest/config";
// Every file seeds a workspace of its own before its tests (a few seconds: 32 accounts' passwords are hashed), so hooks get longer than the default.
export default defineConfig({ test: { include: ["src/**/*.test.ts"], environment: "node", fileParallelism: false, hookTimeout: 60_000, testTimeout: 20_000 } });
