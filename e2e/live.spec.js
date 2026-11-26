/**
 * @file Smoke test against the real Frankfurter API: npm run test:e2e:live.
 * Uses plain Playwright `test`, so nothing is faked.
 */

import { expect, test } from "@playwright/test";
import { ui } from "./fixtures";

// Only checks things that stay true while rates change: names load, and the
// base converts to itself as 1.00
for (const base of ["EUR", "USD"]) {
  test(`the real API still works for ${base}`, async ({ page }) => {
    const app = ui(page);
    await page.goto("/");
    await app.base.selectOption(base);
    await app.convert.click();

    await expect(app.card("SEK")).toContainText("Swedish Krona", {
      timeout: 15000,
    });
    await expect(app.card(base).locator(".card-value")).toHaveText("1.00");
    await expect(app.alert).toBeHidden();
  });
}
