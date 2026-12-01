import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * The cuj-v2 sites in Chromium, with its WebMCP on, against a stack that is already running (tools/dev-site.mjs): BASE
 * is its gateway, OPERATOR_KEY the key it mints workspaces with. Every test mints a workspace of its own, so they run in parallel.
 * Playwright writes only under OUT_DIR (default <tmp>/sites-e2e), never into the checkout.
 */
const OUT_DIR = process.env.OUT_DIR ?? join(tmpdir(), "sites-e2e");

export default defineConfig({
  testDir: ".",
  testMatch: ["*.spec.ts"],
  fullyParallel: true,
  workers: Number(process.env.WORKERS) || 2,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  outputDir: join(OUT_DIR, "results"),
  reporter: [["list"], ["json", { outputFile: join(OUT_DIR, "results.json") }]],
  use: {
    browserName: "chromium",
    // The browser's own WebMCP (document.modelContext, read with page.webmcp) is behind this feature in Chromium.
    launchOptions: { args: ["--enable-features=WebMCP"] },
    viewport: { width: 1280, height: 900 },
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
});
