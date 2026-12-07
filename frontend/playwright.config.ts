import { defineConfig, devices } from "@playwright/test";

const host = "127.0.0.1";
const baseURL = process.env.E2E_BASE_URL ?? `http://${host}:3000`;
const apiURL = process.env.E2E_API_URL ?? `http://${host}:8000`;
const python = process.env.E2E_PYTHON ?? "python";
const databaseURL =
  process.env.E2E_DATABASE_URL ??
  "postgresql+asyncpg://postgres:postgres@localhost:55432/lelaku_e2e";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 2 : 0,
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
    ["junit", { outputFile: "reports/playwright-junit.xml" }],
  ],
  use: {
    baseURL,
    trace: "retain-on-failure",
    video: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `"${python}" -m scripts.run_e2e_server`,
      cwd: "../backend",
      url: `${apiURL}/health`,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
      env: {
        E2E_DATABASE_URL: databaseURL,
        APP_ENV: "development",
        CORS_ORIGINS: baseURL,
      },
    },
    {
      command: "npm run dev",
      cwd: ".",
      url: baseURL,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
      env: {
        NEXT_PUBLIC_API_BASE_URL: apiURL,
        BACKEND_API_URL: apiURL,
        NEXT_PUBLIC_APP_URL: baseURL,
        NEXT_PUBLIC_ENABLE_SW: "true",
      },
    },
  ],
});
