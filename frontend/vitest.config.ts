import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Test E2E dijalankan oleh Playwright, bukan Vitest.
    include: ["tests/unit/**/*.test.ts"],
    exclude: ["tests/e2e/**", "node_modules/**"],
  },
});
