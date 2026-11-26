/** @file End-to-end tests of failing and stalled requests. */

import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, RATES, reply, test, ui, type Handler } from "./fixtures";

/** Rows of [name, request handler that fails, expected alert text]. */
const failures: [string, Handler, string | RegExp][] = [
  ["being offline", (r) => r.abort("internetdisconnected"), /Could not reach/],
  [
    "an error status",
    (r) => reply(r, { status: 422, message: "invalid currency: XXX" }, 422),
    "error (422): invalid currency: XXX.",
  ],
  ["a bad body", (r) => reply(r, "{nope"), /unexpected response/],
];

// One test per row: succeed, fail, then succeed again
for (const [name, handler, message] of failures) {
  test(`reports ${name} and recovers`, async ({ page, api }) => {
    const app = ui(page);
    await page.goto("/");
    await app.convert.click();
    await expect(app.cards).toHaveCount(5);

    // Old results must disappear when the next request fails
    api.rates = handler;
    await app.convert.click();
    await expect(app.alert).toContainText(message);
    await expect(app.spinner).toBeHidden();
    await expect(app.cards).toHaveCount(0);
    await expect(app.filter).toBeHidden();

    // Pressing Convert again is the retry
    api.rates = (route) => reply(route, RATES);
    await app.convert.click();
    await expect(app.cards).toHaveCount(5);
    await expect(app.alert).toBeHidden();
  });
}

// Uses a real server that never answers: WebKit does not run XHR timeouts for
// requests held by page.route, so faking the stall there would prove nothing
test("gives up on a stalled request after 10 seconds", async ({ page }) => {
  test.slow();
  // Accepts connections on a free port and never replies
  const server = http.createServer(() => {});
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  // A listening TCP server always reports its address as an AddressInfo
  const { port } = server.address() as AddressInfo;
  // Before the app runs, redirect only the rates request to that server
  await page.addInitScript((stalled) => {
    const { open } = XMLHttpRequest.prototype;
    XMLHttpRequest.prototype.open = function (
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
    ) {
      const target = String(url).includes("/v2/rates") ? stalled : url;
      // true = asynchronous, the default; the typed overload requires it
      return open.call(this, method, target, true);
    };
  }, `http://127.0.0.1:${port}/`);

  try {
    const app = ui(page);
    await page.goto("/");
    // The app's limit is 10 s; allow a little for timer precision
    const started = Date.now();
    await app.convert.click();
    await expect(app.alert).toContainText("took too long", { timeout: 15000 });
    expect(Date.now() - started).toBeGreaterThanOrEqual(9500);
    await expect(app.spinner).toBeHidden();
  // Close the server even if an assertion failed
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

// Names are optional: no alert and the conversion still works
test("converts without names if they cannot be loaded", async ({
  page,
  api,
}) => {
  const app = ui(page);
  api.names = (route) => route.abort();
  await page.goto("/");
  await app.convert.click();
  await expect(app.cards).toHaveCount(5);
  await expect(app.card("SEK").locator(".card-name")).toHaveText("");
  await expect(app.alert).toBeHidden();
});
