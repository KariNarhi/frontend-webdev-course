/**
 * @file Tests of main.ts against the real index.html, in jsdom with
 * XMLHttpRequest faked. Checks wiring and data flow; layout is tested in e2e/.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real markup is tested, so renamed IDs or attributes are noticed
const html = readFileSync(resolve(process.cwd(), "src/index.html"), "utf8");
const body = new DOMParser().parseFromString(html, "text/html").body.innerHTML;

// Request addresses that main.ts is expected to use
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

/** Every FakeXhr created by the current copy of main.ts. */
let requests: FakeXhr[];

/** The events of a request that main.ts listens to. */
type XhrEvent = "load" | "error" | "timeout";

/**
 * Stands in for XMLHttpRequest. Nothing is sent: the test decides when and how
 * each request ends by calling respond() or fail().
 */
class FakeXhr {
  // readyState values that main.ts compares against
  static UNSENT = 0;
  static OPENED = 1;
  static DONE = 4;

  // State read by main.ts
  readyState = 0;
  status = 0;
  responseText = "";
  // Set by main.ts and open(); unset until then
  method?: string;
  url?: string;
  timeout?: number;
  // Recorded for assertions: send() count and registered handlers
  sends = 0;
  listeners: Partial<Record<XhrEvent, () => void>> = {};

  /** Registers the instance so that tests can find it. */
  constructor() {
    requests.push(this);
  }
  /** One handler per event type is enough here. */
  addEventListener(type: XhrEvent, listener: () => void) {
    this.listeners[type] = listener;
  }
  /**
   * @param method HTTP method.
   * @param url    Request address.
   */
  open(method: string, url: string) {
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
   * @param status   HTTP status.
   * @param response Body; anything but a string is sent as JSON.
   */
  respond(status: number, response: unknown) {
    this.readyState = FakeXhr.DONE;
    this.status = status;
    this.responseText =
      typeof response === "string" ? response : JSON.stringify(response);
    this.listeners.load?.();
  }
  /**
   * Ends the request without an answer.
   *
   * @param type Which event to fire.
   */
  fail(type: Exclude<XhrEvent, "load">) {
    this.readyState = FakeXhr.DONE;
    this.status = 0;
    this.listeners[type]?.();
  }
}

// --- Reading the page --------------------------------------------------------

/**
 * The first element matching the selector. Throws if there is none, so tests
 * need no null checks; use document.querySelector to assert absence.
 */
const $ = <T extends Element = HTMLElement>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Nothing matches ${selector}`);
  return element;
};
/** All result cards. */
const cards = () => [
  ...document.querySelectorAll<HTMLLIElement>("#currency-list > li"),
];
/** Codes of the cards the filter has not hidden. */
const shown = () => cards().filter((c) => !c.hidden).map((c) => c.dataset.code);
/** The card of a currency. */
const card = (code: string) => $<HTMLLIElement>(`[data-code="${code}"]`);
/** The value line of a currency's card. */
const value = (code: string) => $(`[data-code="${code}"] .card-value`);
/** The rates request if one has been made, otherwise undefined. */
const findRatesXhr = () =>
  requests.find((r) => r.url?.startsWith(RATES_URL));

/** Narrows a looked-up request, failing the test if it was never made. */
const made = (request: FakeXhr | undefined): FakeXhr => {
  if (!request) throw new Error("The request was not made");
  return request;
};
/** The names request. */
const namesXhr = () => made(requests.find((r) => r.url === NAMES_URL));
/** The rates request; one object is reused, so it shows the latest submit. */
const ratesXhr = () => made(findRatesXhr());

// --- Acting as the user ------------------------------------------------------

/** Submits like the button does, including the browser's validation. */
const submit = () => $<HTMLFormElement>("#currency-converter-form").requestSubmit();
/**
 * Submits and answers successfully.
 *
 * @param rates Response body; may hold invalid items on purpose.
 */
const convert = (rates: unknown[] = RATES) => {
  submit();
  ratesXhr().respond(200, rates);
};
/** Sets the base dropdown without telling the app, as a restore would. */
const setBase = (value: string) => {
  $<HTMLSelectElement>("#base").value = value;
};
/** Sets the sum field. */
const setSum = (value: string) => {
  $<HTMLInputElement>("#sum").value = value;
};
/** Picks a currency in the dropdown the way a user would. */
const selectBase = (value: string) => {
  setBase(value);
  $("#base").dispatchEvent(new Event("change"));
};
/** Types the text into the filter box. */
const typeFilter = (value: string) => {
  $<HTMLInputElement>("#currency-filter").value = value;
  $("#currency-filter").dispatchEvent(new Event("input"));
};

/**
 * Loads a fresh page and a fresh copy of main.ts, which does its setup on
 * import.
 *
 * @param beforeImport Changes the page before the script runs, e.g. to imitate
 *     a value restored by the browser.
 */
const startApp = async (beforeImport: () => void = () => {}) => {
  vi.resetModules();
  requests = [];
  document.body.innerHTML = body;
  beforeImport();
  await import("../src/main");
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
    await startApp(() => setBase("USD"));
    expect($("#currency-indicator").textContent).toBe("$");
    submit();
    expect(ratesXhr().url).toBe(RATES_URL + "USD");
  });

  it("syncs the symbol when the browser restores the base late", () => {
    setBase("USD");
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
    setSum("100");
    convert();
    expect(shown()).toEqual(["BTC", "SEK", "USD"]);
    expect(value("SEK").textContent).toBe(
      "1,120.00",
    );
    expect(value("BTC").textContent).toBe(
      "0.00185",
    );
    expect(card("SEK").style.getPropertyValue("--chars")).toBe("8");
    expect($("#filter-field").hidden).toBe(false);
  });

  it("titles only shortened values with the full number", () => {
    setSum("1000000000");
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
    setSum("10");
    submit();
    setSum("500");
    ratesXhr().respond(200, RATES);
    expect(value("SEK").textContent).toBe("112.00");
  });

  it("inserts API text as text, not HTML", () => {
    // Markup in API data must show up as plain text, not become elements
    namesXhr().respond(200, [{ iso_code: "<b>X</b>", name: "<img src=x>" }]);
    convert([{ quote: "<b>X</b>", rate: 1 }]);
    expect(document.querySelector("#currency-list b")).toBeNull();
    expect(document.querySelector("#currency-list img")).toBeNull();
    expect($(".card-code").textContent).toBe("<b>X</b>");
    expect($(".card-name").textContent).toBe("<img src=x>");
  });

  it.each(["", "1000000000001", "0"])(
    "does not submit the sum '%s'",
    (value) => {
      setSum(value);
      submit();
      expect(findRatesXhr()).toBeUndefined();
    },
  );

  it("accepts the maximum sum", () => {
    setSum("1000000000000");
    submit();
    expect(ratesXhr().sends).toBe(1);
  });
});

// Every failure type goes the same way: message, cleanup, then recovery
describe("errors", () => {
  /** Rows of [name, how the request fails, expected message]. */
  const failures: [string, (x: FakeXhr) => void, RegExp][] = [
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
  /** The name line of a currency's card. */
  const name = (code: string) => $(`[data-code="${code}"] .card-name`);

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

  it.each<[string, (x: FakeXhr) => void]>([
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
