/** @file End-to-end tests of styling and layout in real browsers. */

import { expect, test, ui } from "./fixtures";

/** Viewport widths: small phone, phone, tablet, desktop. */
const WIDTHS = [320, 393, 768, 1440];

/**
 * Converts and waits until the cards and web fonts are in place, so that
 * measurements are stable.
 *
 * @param {import("@playwright/test").Page} page
 * @param {string} [sum] Value for the sum field.
 * @returns {Promise<void>}
 */
const convert = async (page, sum = "1") => {
  const app = ui(page);
  await app.sum.fill(sum);
  await app.convert.click();
  await expect(app.cards).toHaveCount(5);
  await page.evaluate(() => document.fonts.ready);
};

/**
 * @param {import("@playwright/test").Page} page
 * @returns {Promise<number>} Number of columns in the card grid.
 */
const columns = (page) =>
  page
    .locator("#currency-list")
    .evaluate(
      (list) => getComputedStyle(list).gridTemplateColumns.split(" ").length,
    );

/**
 * @param {import("@playwright/test").Page} page
 * @returns {Promise<number>} Pixels the page can scroll sideways; 0 is wanted.
 */
const sidewaysOverflow = (page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

// The external stylesheet and fonts, and the theme built on them
test("loads Bootstrap, the fonts and the theme", async ({ page }) => {
  await convert(page);
  // Empty if the stylesheet failed to load, e.g. on an integrity mismatch
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--bs-blue"),
    ),
  ).not.toBe("");

  // Fonts load asynchronously, so poll until each one is ready
  for (const family of ["Bebas Neue", "Poppins"]) {
    await expect
      .poll(() =>
        page.evaluate(
          (name) =>
            [...document.fonts].some(
              (f) => f.family.includes(name) && f.status === "loaded",
            ),
          family,
        ),
      )
      .toBe(true);
  }

  // Two visible results of gta-vi-theme.css
  await expect(page.locator("body")).toHaveCSS(
    "background-image",
    /linear-gradient/,
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS(
    "font-family",
    /Bebas Neue/,
  );
});

test("hides the number input arrows", async ({ page }) => {
  await expect(ui(page).sum).toHaveCSS("appearance", "textfield");
});

// 44 px is the usual minimum size for a touch target
test("has controls tall enough to tap", async ({ page }) => {
  await convert(page);
  const app = ui(page);
  for (const control of [app.base, app.sum, app.convert, app.filter]) {
    expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
});

// The same layout checks at each width
for (const width of WIDTHS) {
  test(`fits a ${width}px wide screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await convert(page);
    const app = ui(page);
    const base = await app.base.boundingBox();
    const sum = await app.sum.boundingBox();
    const button = await app.convert.boundingBox();

    // 576 px is where Bootstrap's "sm" columns start
    if (width < 576) {
      // stacked
      expect(sum.y).toBeGreaterThan(base.y + base.height);
      expect(button.y).toBeGreaterThan(sum.y + sum.height);
      expect(await columns(page)).toBe(2);
    } else {
      // one row
      expect(Math.abs(base.y - sum.y)).toBeLessThan(2);
      expect(Math.abs(button.y - sum.y)).toBeLessThan(2);
      expect(await columns(page)).toBeGreaterThanOrEqual(width < 1000 ? 4 : 6);
    }
    expect(await sidewaysOverflow(page)).toBe(0);
  });
}

// Long full numbers and the shortened form, on the narrowest screen
for (const sum of ["999999", "1000000000000"]) {
  test(`keeps values for ${sum} on one line in their cards`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await convert(page, sum);
    // Measure every value in the page in one pass
    const values = await page.locator(".card-value").evaluateAll((elements) =>
      elements.map((e) => ({
        text: e.textContent,
        overflow: e.scrollWidth - e.clientWidth,
        lines: Math.round(
          e.offsetHeight / parseFloat(getComputedStyle(e).lineHeight),
        ),
      })),
    );
    for (const value of values) {
      expect(value, value.text).toMatchObject({ lines: 1 });
      expect(value.overflow, value.text).toBeLessThanOrEqual(0);
    }
    expect(await sidewaysOverflow(page)).toBe(0);
  });
}

// A clamped name has more content than height, and takes no extra room
test("cuts long names to two lines and keeps values aligned", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await convert(page);
  const long = ui(page).card("BAM").locator(".card-name");
  const short = ui(page).card("BTC").locator(".card-name");

  await expect(long).toHaveAttribute(
    "title",
    "Bosnia and Herzegovina Convertible Mark",
  );
  expect(await long.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
  expect((await long.boundingBox()).height).toBe(
    (await short.boundingBox()).height,
  );
});
