/** @file End-to-end tests of the Sum field's native validation. */

import { expect, test, ui } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

// The browser's own validation (required, min, max) must stop the submit
// before any request: empty, zero, negative and above the maximum
for (const value of ["", "0", "-5", "1000000000001"]) {
  test(`blocks the sum "${value}"`, async ({ page, api }) => {
    const app = ui(page);
    await app.sum.fill(value);
    await app.convert.click();
    expect(await app.sum.evaluate((input: HTMLInputElement) => input.validity.valid)).toBe(false);
    await expect(app.spinner).toBeHidden();
    await expect(app.cards).toHaveCount(0);
    expect(api.rateRequests).toEqual([]);
  });
}

test("accepts the maximum sum", async ({ page }) => {
  const app = ui(page);
  await app.sum.fill("1000000000000");
  await app.convert.click();
  await expect(app.cards).toHaveCount(5);
});

// Hiding the arrow buttons must not remove keyboard stepping (step 0.01)
test("steps the sum with the arrow keys", async ({ page }) => {
  const app = ui(page);
  await app.sum.press("ArrowUp");
  await expect(app.sum).toHaveValue("1.01");
  await app.sum.press("ArrowDown");
  await expect(app.sum).toHaveValue("1");
});
