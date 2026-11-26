/** @file End-to-end tests of converting, filtering and the base. */

import type { Route } from "@playwright/test";
import { expect, NAMES, reply, test, ui } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("starts with only the form", async ({ page }) => {
  const app = ui(page);
  await expect(app.sum).toHaveValue("1");
  await expect(app.symbol).toHaveText("€");
  await expect(app.spinner).toBeHidden();
  await expect(app.alert).toBeHidden();
  await expect(app.filter).toBeHidden();
  await expect(app.cards).toHaveCount(0);
});

// Touch devices (the iphone project) tap, the others click
test("converts with a click or tap", async ({ page, hasTouch, api }) => {
  const app = ui(page);
  await app.sum.fill("100");
  if (hasTouch) await app.convert.tap();
  else await app.convert.click();

  await expect(app.visibleCards).toHaveCount(5);
  await expect(app.card("SEK")).toContainText("Swedish Krona");
  await expect(app.card("SEK").locator(".card-value")).toHaveText("1,120.00");
  await expect(app.filter).toBeVisible();
  await expect(app.spinner).toBeHidden();
  expect(api.rateRequests).toEqual(["EUR"]);
});

test("converts with Enter in the sum field", async ({ page }) => {
  const app = ui(page);
  await app.sum.press("Enter");
  await expect(app.cards).toHaveCount(5);
});

test("switches the base currency", async ({ page, api }) => {
  const app = ui(page);
  await app.base.selectOption("USD");
  await expect(app.symbol).toHaveText("$");
  await app.convert.click();
  await expect(app.cards).toHaveCount(5);
  expect(api.rateRequests).toEqual(["USD"]);
});

// Holding the request keeps the loading state visible long enough to check
test("shows the spinner while rates load", async ({ page, api }) => {
  const app = ui(page);
  // Keep the route instead of answering it
  let held: Route | undefined;
  api.rates = (route) => (held = route);
  await app.convert.click();
  await expect(app.spinner).toBeVisible();

  // Answer once the request has reached the handler
  await expect.poll(() => Boolean(held)).toBe(true);
  await reply(held!, [{ quote: "SEK", rate: 11.2 }]);
  await expect(app.spinner).toBeHidden();
  await expect(app.cards).toHaveCount(1);
});

// Checks real visibility, which depends on the CSS as well as `hidden`
test("filters by code or name", async ({ page }) => {
  const app = ui(page);
  await app.convert.click();
  await expect(app.cards).toHaveCount(5);

  await app.filter.fill("btc");
  await expect(app.visibleCards).toHaveCount(1);
  await app.filter.fill("krona");
  await expect(app.visibleCards).toContainText("SEK");
  await app.filter.fill("zzzz");
  await expect(app.visibleCards).toHaveCount(0);
  await expect(app.noMatches).toBeVisible();
  await app.filter.fill("");
  await expect(app.visibleCards).toHaveCount(5);
  await expect(app.noMatches).toBeHidden();
});

// Rates first, names afterwards: the opposite of the usual order
test("fills in names that arrive late", async ({ page, api }) => {
  const app = ui(page);
  let held: Route | undefined;
  api.names = (route) => (held = route);
  // Load again so that the names request goes to the new handler
  await page.reload();
  await app.convert.click();
  await expect(app.card("SEK")).toBeVisible();
  await expect(app.card("SEK").locator(".card-name")).toHaveText("");

  await expect.poll(() => Boolean(held)).toBe(true);
  await reply(held!, NAMES);
  await expect(app.card("SEK")).toContainText("Swedish Krona");
});

// Some browsers (Firefox) restore the selection on reload, others do not.
// Either way the dropdown, the symbol and the request must agree.
test("keeps the shown and requested base in step after reload", async ({
  page,
  api,
}) => {
  const app = ui(page);
  await app.base.selectOption("USD");
  await page.reload();

  const shown = await app.base.inputValue();
  await expect(app.symbol).toHaveText(shown === "USD" ? "$" : "€");
  await app.convert.click();
  await expect(app.cards).toHaveCount(5);
  expect(api.rateRequests).toEqual([shown]);
});
