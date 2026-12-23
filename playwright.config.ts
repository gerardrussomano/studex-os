import { defineConfig, devices } from "@playwright/test";

/**
 * Runs against a production build (`pnpm build && pnpm start`) using the
 * test-only "e2e" sign-in (E2E_AUTH_SECRET). Reuses a server already running.
 */
const PORT = Number(process.env.E2E_PORT ?? 3000);
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  use: {
    actionTimeout: 10_000,
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
  },
  webServer: {
    command: `pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: !process.env.E2E_ISOLATED,
    timeout: 60_000,
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: { executablePath: process.env.PW_CHROMIUM },
      },
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], launchOptions: { executablePath: process.env.PW_CHROMIUM } },
    },
  ],
});
