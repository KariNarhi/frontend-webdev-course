/** @file Playwright configuration, used by "npm run test:e2e". */

import { defineConfig, devices } from "@playwright/test";

/** Port of the test server; differs from the one "npm start" uses. */
const PORT = 8090;
/** LIVE=1 runs only the smoke test that calls the real API. */
const live = Boolean(process.env.LIVE);

/** End-to-end test settings. */
export default defineConfig({
  testDir: "e2e",
  testMatch: live ? "live.spec.js" : "*.spec.js",
  testIgnore: live ? [] : "live.spec.js",
  fullyParallel: true,
  // On CI, a forgotten test.only fails the run
  forbidOnly: Boolean(process.env.CI),
  // Terminal list plus an HTML report; live runs keep their own folder
  reporter: [
    ["list"],
    [
      "html",
      {
        open: "never",
        outputFolder: live ? "playwright-report-live" : "playwright-report",
      },
    ],
  ],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // A trace for debugging is kept only for failed tests
    trace: "retain-on-failure",
  },
  // Every spec runs once per project
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "iphone", use: { ...devices["iPhone 15"] } },
  ],
  // Started before the tests and stopped afterwards
  webServer: {
    // The minified bundle, without the dev server's reload client
    command: `npx webpack serve --mode production --no-live-reload --no-hot --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    // Locally, a server already on the port is used as it is
    reuseExistingServer: !process.env.CI,
  },
});
