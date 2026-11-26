/**
 * @file Tests of main.js against the real index.html, in jsdom with
 * XMLHttpRequest faked. Checks wiring and data flow; layout is tested in e2e/.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real markup is tested, so renamed IDs or attributes are noticed
const html = readFileSync(resolve(process.cwd(), "src/index.html"), "utf8");
const body = new DOMParser().parseFromString(html, "text/html").body.innerHTML;

// Request addresses that main.js is expected to use
const RATES_URL = "https://api.frankfurter.dev/v2/rates?base=";
const NAMES_URL = "https://api.frankfurter.dev/v2/currencies";
/** Fake rates response: a tiny, a normal and a near-1 rate. */
const RATES = [
  { quote: "BTC", rate: 0.0000185 },
  { quote: "SEK", rate: 11.2 },
  { quote: "USD", rate: 1.1 },
];
/** Fake names response matching RATES. */
const NAMES = [
  { iso_code: "BTC", name: "Bitcoin" },
  { iso_code: "SEK", name: "Swedish Krona" },
  { iso_code: "USD", name: "United States Dollar" },
];

/**
 * Every FakeXhr created by the current copy of main.js.
 *
 * @type {FakeXhr[]}
 */
let requests;

/**
 * Stands in for XMLHttpRequest. Nothing is sent: the test decides when and how
 * each request ends by calling respond() or fail().
 */
class FakeXhr {
  // readyState values that main.js compares against
  static UNSENT = 0;
  static OPENED = 1;
  static DONE = 4;

  // State read by main.js
  readyState = 0;
  status = 0;
  responseText = "";
  // Recorded for assertions: send() count and registered handlers
  sends = 0;
  listeners = {};

  /** Registers the instance so that tests can find it. */
  constructor() {
    requests.push(this);
  }
  /**
   * @param {string} type       "load", "error" or "timeout".
   * @param {Function} listener One handler per type is enough here.
   */
  addEventListener(type, listener) {
    this.listeners[type] = listener;
  }
  /**
   * @param {string} method HTTP method.
   * @param {string} url    Request address.
   */
  open(method, url) {
    this.method = method;
    this.url = url;
    this.readyState = FakeXhr.OPENED;
  }
  /** Only counts the call. */
  send() {
    this.sends++;
  }
  /**
   * Completes the request as if the server answered.
   *
   * @param {number} status HTTP status.
   * @param {*} response    Body; anything but a string is sent as JSON.
   */
  respond(status, response) {
    this.readyState = FakeXhr.DONE;
    this.status = status;
    this.responseText =
      typeof response === "string" ? response : JSON.stringify(response);
    this.listeners.load?.();
  }
  /**
   * Ends the request without an answer.
   *
   * @param {"error"|"timeout"} type Which event to fire.
   */
  fail(type) {
    this.readyState = FakeXhr.DONE;
    this.status = 0;
    this.listeners[type]?.();
  }
}

// --- Reading the page --------------------------------------------------------

/** @param {string} selector @returns {?Element} First match. */
const $ = (selector) => document.querySelector(selector);
/** @returns {HTMLLIElement[]} All result cards. */
const cards = () => [...document.querySelectorAll("#currency-list > li")];
/** @returns {string[]} Codes of the cards the filter has not hidden. */
const shown = () => cards().filter((c) => !c.hidden).map((c) => c.dataset.code);
/** @param {string} code @returns {?HTMLLIElement} That card. */
const card = (code) => $(`[data-code="${code}"]`);
/** @returns {FakeXhr|undefined} The names request. */
const namesXhr = () => requests.find((r) => r.url === NAMES_URL);
/** The rates request; one object is reused, so it shows the latest submit. */
const ratesXhr = () => requests.find((r) => r.url?.startsWith(RATES_URL));

// --- Acting as the user ------------------------------------------------------

/** Submits like the button does, including the browser's validation. */
const submit = () => $("#currency-converter-form").requestSubmit();
/**
 * Submits and answers successfully.
 *
 * @param {object[]} [rates] Response body.
 */
const convert = (rates = RATES) => {
  submit();
  ratesXhr().respond(200, rates);
};
/** @param {"EUR"|"USD"} value Currency to pick in the dropdown. */
const selectBase = (value) => {
  $("#base").value = value;
  $("#base").dispatchEvent(new Event("change"));
};
/** @param {string} value Text to put in the filter box. */
const typeFilter = (value) => {
  $("#currency-filter").value = value;
  $("#currency-filter").dispatchEvent(new Event("input"));
};

/**
 * Loads a fresh page and a fresh copy of main.js, which does its setup on
 * import.
 *
 * @param {() => void} [beforeImport] Changes the page before the script runs,
 *     e.g. to imitate a value restored by the browser.
 * @returns {Promise<void>}
 */
const startApp = async (beforeImport = () => {}) => {
  vi.resetModules();
  requests = [];
  document.body.innerHTML = body;
  beforeImport();
  await import("../src/main.js");
};

// Every test starts with fake requests, a quiet console and a new app
beforeEach(async () => {
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  vi.spyOn(console, "log").mockImplementation(() => {});
  await startApp();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Initial page state and how the base currency reaches the request
describe("start and base currency", () => {
  it("shows no spinner, error, filter or cards", () => {
    expect($("#isLoading").style.display).toBe("none");
    expect($("#error-message").hidden).toBe(true);
    expect($("#filter-field").hidden).toBe(true);
    expect(cards()).toHaveLength(0);
  });

  it("switches the currency symbol", () => {
    selectBase("USD");
    expect($("#currency-indicator").textContent).toBe("$");
    selectBase("EUR");
    expect($("#currency-indicator").textContent).toBe("€");
  });

  it.each(["EUR", "USD"])("requests %s rates with a timeout", (base) => {
    selectBase(base);
    submit();
    expect(ratesXhr()).toMatchObject({
      method: "GET",
      url: RATES_URL + base,
      timeout: 10000,
      sends: 1,
    });
  });

  it("uses a base the browser restored without a change event", async () => {
    await startApp(() => ($("#base").value = "USD"));
    expect($("#currency-indicator").textContent).toBe("$");
    submit();
    expect(ratesXhr().url).toBe(RATES_URL + "USD");
  });

  it("syncs the symbol when the browser restores the base late", () => {
    $("#base").value = "USD";
    window.dispatchEvent(new Event("pageshow"));
    expect($("#currency-indicator").textContent).toBe("$");
  });
});

// From submit to rendered cards
describe("conversion", () => {
  it("shows the spinner until the response arrives", () => {
    submit();
    expect($("#isLoading").style.display).toBe("flex");
    ratesXhr().respond(200, RATES);
    expect($("#isLoading").style.display).toBe("none");
  });

  it("renders a card per rate, multiplied by the sum", () => {
    $("#sum").value = "100";
    convert();
    expect(shown()).toEqual(["BTC", "SEK", "USD"]);
    expect(card("SEK").querySelector(".card-value").textContent).toBe(
      "1,120.00",
    );
    expect(card("BTC").querySelector(".card-value").textContent).toBe(
      "0.00185",
    );
    expect(card("SEK").style.getPropertyValue("--chars")).toBe("8");
    expect($("#filter-field").hidden).toBe(false);
  });

  it("titles only shortened values with the full number", () => {
    $("#sum").value = "1000000000";
    convert();
    expect(card("SEK").title).toBe("11,200,000,000.00");
    expect(card("BTC").title).toBe("");
  });

  it("replaces earlier results", () => {
    convert();
    convert([RATES[1]]);
    expect(shown()).toEqual(["SEK"]);
  });

  it("uses the sum that was submitted", () => {
    $("#sum").value = "10";
    submit();
    $("#sum").value = "500";
    ratesXhr().respond(200, RATES);
    expect(card("SEK").querySelector(".card-value").textContent).toBe("112.00");
  });

  it("inserts API text as text, not HTML", () => {
    // Markup in API data must show up as plain text, not become elements
    namesXhr().respond(200, [{ iso_code: "<b>X</b>", name: "<img src=x>" }]);
    convert([{ quote: "<b>X</b>", rate: 1 }]);
    expect($("#currency-list b")).toBeNull();
    expect($("#currency-list img")).toBeNull();
    expect($(".card-code").textContent).toBe("<b>X</b>");
    expect($(".card-name").textContent).toBe("<img src=x>");
  });

  it.each(["", "1000000000001", "0"])(
    "does not submit the sum '%s'",
    (value) => {
      $("#sum").value = value;
      submit();
      expect(ratesXhr()).toBeUndefined();
    },
  );

  it("accepts the maximum sum", () => {
    $("#sum").value = "1000000000000";
    submit();
    expect(ratesXhr().sends).toBe(1);
  });
});

// Every failure type goes the same way: message, cleanup, then recovery
describe("errors", () => {
  /** Rows of [name, how the request fails, expected message]. */
  const failures = [
    ["a network error", (x) => x.fail("error"), /Could not reach/],
    ["a timeout", (x) => x.fail("timeout"), /took too long/],
    ["an error status", (x) => x.respond(500, "oops"), /error \(500\)/],
    ["bad JSON", (x) => x.respond(200, "{nope"), /unexpected response/],
    ["a bad item", (x) => x.respond(200, [null]), /unexpected response/],
  ];

  it.each(failures)("handles %s and recovers", (_, fail, message) => {
    // Arrange: earlier results and an active filter, then a failing request
    convert();
    typeFilter("zzzz");
    submit();
    fail(ratesXhr());
    expect($("#error-message").hidden).toBe(false);
    expect($("#error-message").textContent).toMatch(message);
    expect($("#isLoading").style.display).toBe("none");
    expect(cards()).toHaveLength(0);
    expect($("#filter-field").hidden).toBe(true);
    expect($("#no-matches").hidden).toBe(true);

    // The next submit clears the message and works normally
    typeFilter("");
    submit();
    expect($("#error-message").hidden).toBe(true);
    ratesXhr().respond(200, RATES);
    expect(cards()).toHaveLength(3);
  });
});

// The optional names request: when it is sent, retried and applied
describe("currency names", () => {
  /** @param {string} code @returns {Element} The card's name line. */
  const name = (code) => card(code).querySelector(".card-name");

  it("requests them once at load, not again while in flight", () => {
    expect(namesXhr()).toMatchObject({ timeout: 10000, sends: 1 });
    convert();
    expect(namesXhr().sends).toBe(1);
  });

  it("does not request them again after success", () => {
    namesXhr().respond(200, NAMES);
    convert();
    expect(namesXhr().sends).toBe(1);
    expect(name("SEK").textContent).toBe("Swedish Krona");
    expect(name("SEK").title).toBe("Swedish Krona");
  });

  it.each([
    ["a network error", (x) => x.fail("error")],
    ["an error status", (x) => x.respond(500, "")],
    ["bad JSON", (x) => x.respond(200, "{nope")],
  ])("retries on the next submit after %s, silently", (_, fail) => {
    fail(namesXhr());
    expect($("#error-message").hidden).toBe(true);
    convert();
    expect(namesXhr().sends).toBe(2);
    expect(name("SEK").textContent).toBe("");
  });

  it("fills cards that are already shown and keeps the filter", () => {
    convert();
    typeFilter("krona");
    expect(shown()).toEqual([]);
    namesXhr().respond(200, NAMES);
    expect(shown()).toEqual(["SEK"]);
    expect($("#no-matches").hidden).toBe(true);
  });

  it("does not report 'no matches' before any conversion", () => {
    namesXhr().respond(200, NAMES);
    expect($("#no-matches").hidden).toBe(true);
  });
});

// Filtering with both rates and names loaded
describe("filter", () => {
  beforeEach(() => {
    namesXhr().respond(200, NAMES);
    convert();
  });

  it("filters by code or name", () => {
    typeFilter("btc");
    expect(shown()).toEqual(["BTC"]);
    typeFilter("dollar");
    expect(shown()).toEqual(["USD"]);
    typeFilter("");
    expect(shown()).toEqual(["BTC", "SEK", "USD"]);
  });

  it("says when nothing matches", () => {
    typeFilter("zzzz");
    expect($("#no-matches").hidden).toBe(false);
  });

  it("stays applied after converting again", () => {
    typeFilter("sek");
    convert();
    expect(shown()).toEqual(["SEK"]);
  });
});
