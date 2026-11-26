/** @file Vitest configuration, used by "npm test". */

import { defineConfig } from "vitest/config";

/** Unit and DOM tests. Playwright specs in e2e/ are not included. */
export default defineConfig({
  test: {
    // Gives the tests a document and window
    environment: "jsdom",
    include: ["test/**/*.test.js"],
    reporters: [
      "default",
      // One self-contained file that opens without a server
      ["html", { outputDir: "vitest-report", singleFile: true }],
    ],
  },
});
