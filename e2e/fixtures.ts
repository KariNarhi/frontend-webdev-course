/**
 * @file Shared setup of the end-to-end tests: fake Frankfurter API, page error
 * check and page locators.
 */

import {
  expect,
  test as base,
  type Page,
  type Route,
} from "@playwright/test";

/** Fake rates, chosen to cover tiny, normal and very large values. */
export const RATES = [
  { quote: "BAM", rate: 1.96 },
  { quote: "BTC", rate: 0.0000185 },
  { quote: "IRR", rate: 2139625 },
  { quote: "SEK", rate: 11.2 },
  { quote: "USD", rate: 1.1 },
];

/** Fake names for RATES; BAM's is the longest, for the clamping test. */
export const NAMES = [
  { iso_code: "BAM", name: "Bosnia and Herzegovina Convertible Mark" },
  { iso_code: "BTC", name: "Bitcoin" },
  { iso_code: "IRR", name: "Iranian Rial" },
  { iso_code: "SEK", name: "Swedish Krona" },
  { iso_code: "USD", name: "United States Dollar" },
];

/**
 * Answers an intercepted request.
 *
 * @param route  The held request.
 * @param body   Anything but a string is sent as JSON.
 * @param status HTTP status.
 */
export const reply = (
  route: Route,
  body: unknown,
  status = 200,
): Promise<void> =>
  route.fulfill({
    status,
    // The page is on another origin, so CORS must allow it
    headers: { "Access-Control-Allow-Origin": "*" },
    contentType: "application/json",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

/**
 * Decides what happens to an intercepted request: answer it, abort it, or do
 * nothing and so leave it pending.
 */
export type Handler = (route: Route) => unknown;

/** The fake API of one test. Replace `rates` or `names` to fail or delay. */
export interface FakeApi {
  rates: Handler;
  names: Handler;
  /** Base currency of each rates request; null if it had none. */
  rateRequests: (string | null)[];
}

/**
 * Playwright's `test` with two automatic fixtures: `api` (FakeApi) and
 * `pageErrors`. Both are active even when a test does not ask for them.
 */
export const test = base.extend<{ api: FakeApi; pageErrors: string[] }>({
  // Set up before the test opens the page, so no request is missed
  api: [
    async ({ page }, use) => {
      const api: FakeApi = {
        rates: (route) => reply(route, RATES),
        names: (route) => reply(route, NAMES),
        rateRequests: [],
      };
      // Send each API call to the handler the test currently has set
      await page.route("https://api.frankfurter.dev/**", (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === "/v2/currencies") return api.names(route);
        if (url.pathname === "/v2/rates") {
          api.rateRequests.push(url.searchParams.get("base"));
          return api.rates(route);
        }
        // An address the app is not expected to call
        return route.abort();
      });
      // The test runs here
      await use(api);
    },
    { auto: true },
  ],
  // Any uncaught exception in the page fails the test after it has run
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await use(errors);
      expect(errors, "uncaught errors in the page").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/**
 * Locators for the parts of the page, found the way a user would (labels and
 * roles) where possible.
 *
 * @returns Locators; `card(code)` returns one card.
 */
export const ui = (page: Page) => ({
  base: page.getByLabel("Base"),
  sum: page.getByLabel("Sum"),
  convert: page.getByRole("button", { name: "Convert" }),
  symbol: page.locator("#currency-indicator"),
  spinner: page.locator("#isLoading"),
  alert: page.getByRole("alert"),
  filter: page.getByLabel("Filter by currency code or name"),
  noMatches: page.getByText("No matching currencies."),
  cards: page.locator("#currency-list > li"),
  visibleCards: page.locator("#currency-list > li").filter({ visible: true }),
  card: (code: string) => page.locator(`#currency-list > li[data-code="${code}"]`),
});
