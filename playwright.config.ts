import { defineConfig } from "@playwright/test";

/**
 * Tests end-to-end (brief §9). Ils tournent contre une app déjà lancée
 * (E2E_BASE_URL, défaut http://127.0.0.1:3100) branchée sur une base contenant
 * au moins un compte avec deux contacts (export réel ou fixture mini-export).
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100",
    trace: "off",
    viewport: { width: 1400, height: 900 },
  },
});
