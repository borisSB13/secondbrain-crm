import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@sbcrm/core": path.resolve(__dirname, "packages/core/src/index.ts"),
      "@sbcrm/db": path.resolve(__dirname, "packages/db/src/index.ts"),
      "@sbcrm/ai": path.resolve(__dirname, "packages/ai/src/index.ts"),
      "server-only": path.resolve(__dirname, "tests/stubs/server-only.ts"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts", "packages/*/src/**/*.test.ts", "apps/web/src/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
