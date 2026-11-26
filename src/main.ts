/**
 * @file Entry point of the currency converter: DOM handling and requests.
 * Pure logic lives in api.ts, filter.ts and format.ts.
 *
 * Data flow:
 * 1. Page load: the currency symbol is synced with the base dropdown and the
 *    currency names are requested (/v2/currencies -> `currencyNames`).
 * 2. Submit: the sum is captured and the rates for the selected base are
 *    requested (/v2/rates?base=...).
 * 3. Response: parseRatesResponse() validates it.
 * 4. Success: each rate x sum is formatted by formatAmount() and rendered as a
 *    card in #currency-list; the current filter is applied.
 * 5. Failure (bad response, network error, timeout): showError().
 *
 * The element IDs used here are defined in index.html; getElement() checks
 * them, and their element types, as the script starts.
 */

import { parseCurrencies, parseRatesResponse } from "./api";
import { matchesQuery } from "./filter";
import { formatAmount, formatFullAmount, isCompact } from "./format";

/**
 * Looks up an element of index.html and gives it its specific type.
 *
 * @param id   Element ID.
 * @param type Expected class, e.g. HTMLInputElement.
 * @throws Error if there is no such element or it is of another kind, which
 *     means index.html and this file disagree.
 */
const getElement = <T extends HTMLElement>(
  id: string,
  type: new () => T,
): T => {
  const element = document.getElementById(id);
  if (!(element instanceof type)) {
    throw new Error(`index.html has no ${type.name} with id "${id}"`);
  }
  return element;
};

// --- Loading indicator -------------------------------------------------------
// Hidden here and then toggled through style.display by the code below
const isLoading = getElement("isLoading", HTMLDivElement);
isLoading.style.display = "none";

// --- Base currency -----------------------------------------------------------
/** The base currency dropdown. Its value is read directly when submitting. */
const baseSelect = getElement("base", HTMLSelectElement);
/** Where the symbol of the base currency is shown. */
const currencyIndicator = getElement("currency-indicator", HTMLSpanElement);

/**
 * Shows the symbol of the selected base currency next to the sum field.
 * Only EUR and USD are offered, so anything but USD is shown as euro.
 */
const syncCurrencyIndicator = (): void => {
  currencyIndicator.textContent = baseSelect.value === "USD" ? "$" : "€";
};
baseSelect.onchange = syncCurrencyIndicator;
// Browsers may restore the selection on reload without firing "change"
syncCurrencyIndicator();
window.addEventListener("pageshow", syncCurrencyIndicator);

// --- Filter ------------------------------------------------------------------
const filterField = getElement("filter-field", HTMLDivElement);
const currencyFilter = getElement("currency-filter", HTMLInputElement);
const noMatches = getElement("no-matches", HTMLParagraphElement);

/**
 * Currency code to full name, e.g. "SEK" -> "Swedish Krona". Empty until the
 * names request succeeds. Used by the cards and by the filter.
 */
const currencyNames = new Map<string, string>();

/**
 * Shows only the cards whose code or name contains the typed text, and the
 * "no matching currencies" note when that leaves none.
 * Runs on every keystroke, after a conversion and when names arrive.
 */
const applyFilter = (): void => {
  let matches = 0;
  const cards = document.querySelectorAll<HTMLLIElement>("#currency-list > li");
  cards.forEach((card) => {
    // The code is stored on the card; the name may not be known yet.
    // (dataset values are typed as possibly missing, hence the fallback)
    const code = card.dataset.code ?? "";
    const name = currencyNames.get(code) || "";
    card.hidden = !matchesQuery(code, name, currencyFilter.value);
    if (!card.hidden) matches++;
  });
  noMatches.hidden = matches > 0;
};
currencyFilter.addEventListener("input", applyFilter);

// --- Results and errors ------------------------------------------------------
const currencyList = getElement("currency-list", HTMLUListElement);
const errorMessage = getElement("error-message", HTMLDivElement);

/**
 * The single exit for every failed rates request. Stops the spinner, removes
 * old results (they may belong to another base or sum) and shows the message.
 *
 * @param message Text for the user; inserted as text, not HTML.
 */
const showError = (message: string): void => {
  isLoading.style.display = "none";
  currencyList.innerHTML = "";
  filterField.hidden = true;
  noMatches.hidden = true;
  errorMessage.textContent = message;
  errorMessage.hidden = false;
};

/**
 * Writes a currency's full name into its card, or leaves it empty if the name
 * is not known. The title gives the whole name when CSS cuts it off.
 *
 * @param card A result card with `data-code` and `.card-name`.
 */
const setCardName = (card: HTMLLIElement): void => {
  const nameElement = card.querySelector<HTMLElement>(".card-name");
  // Every card is built with a name line; this satisfies the nullable type
  if (!nameElement) return;
  const name = currencyNames.get(card.dataset.code ?? "") || "";
  nameElement.textContent = name;
  nameElement.title = name;
};

// --- Currency names request --------------------------------------------------
// Names are optional: one request covers every currency, and a failure is
// silent. Cards then show codes only and the next conversion tries again.
// It is separate from the rates request, so neither waits for the other.

/** Request object for /v2/currencies, reused for retries. */
const currenciesAjax = new XMLHttpRequest();
currenciesAjax.addEventListener("load", () => {
  // Only "load" is listened to: network errors and timeouts need no handling
  if (currenciesAjax.status !== 200) return;
  const currencies = parseCurrencies(currenciesAjax.responseText);
  if (!currencies) return;
  // Keep the names for cards rendered later and for filtering
  currencies.forEach(([code, name]) => currencyNames.set(code, name));
  // The rates may have been rendered before the names arrived
  currencyList.querySelectorAll("li").forEach(setCardName);
  applyFilter();
  // applyFilter would report "no matches" when there are no cards at all
  if (!currencyList.children.length) noMatches.hidden = true;
});

/**
 * Requests the currency names unless they are already known or on the way.
 * Called at page load and again on each submit, which acts as the retry.
 */
const loadCurrencyNames = (): void => {
  const { readyState } = currenciesAjax;
  const inFlight =
    readyState !== XMLHttpRequest.UNSENT && readyState !== XMLHttpRequest.DONE;
  if (currencyNames.size || inFlight) return;
  currenciesAjax.open("GET", "https://api.frankfurter.dev/v2/currencies");
  currenciesAjax.timeout = 10000;
  currenciesAjax.send();
};
// First attempt, as soon as the page has loaded
loadCurrencyNames();

// --- Exchange rates request --------------------------------------------------

/**
 * The sum as it was when the request was made, so that typing while it loads
 * does not change the result. Set on every submit, before the request.
 */
let submittedSum = 0;

/** Request object for /v2/rates. Calling open() again drops a pending one. */
const exchangeRatesAjax = new XMLHttpRequest();
exchangeRatesAjax.addEventListener("load", () => {
  // 1. Validate: gives either a list of rates or a message for the user.
  // Checking `error` also narrows `rates` to Rate[] further down
  const { status, responseText } = exchangeRatesAjax;
  const { body, rates, error } = parseRatesResponse(status, responseText);

  console.log("Frankfurter response", status, body);

  if (error !== undefined) {
    showError(error);
    return;
  }

  // 2. Replace the old cards with one per received rate
  currencyList.innerHTML = "";
  rates.forEach((item) => {
    const currencyName = item.quote;
    // Rate is "units of the quote currency per 1 base", so multiply by the sum
    const amount = item.rate * submittedSum;
    const value = formatAmount(amount);

    // <li data-code> holding code, name and value
    const listItemElement = document.createElement("li");
    listItemElement.dataset.code = currencyName;
    // Lets the stylesheet shrink long values to fit the card
    listItemElement.style.setProperty("--chars", String(value.length));
    // A shortened value (e.g. 1.01B) keeps the full number as a tooltip
    if (isCompact(amount)) listItemElement.title = formatFullAmount(amount);
    // textContent, never innerHTML: these strings come from the API
    [
      ["card-code", currencyName],
      ["card-name", ""],
      ["card-value", value],
    ].forEach(([className, text]) => {
      const element = document.createElement("div");
      element.className = className;
      element.textContent = text;
      listItemElement.appendChild(element);
    });
    setCardName(listItemElement);
    currencyList.appendChild(listItemElement);
  });

  // 3. Reveal the filter, apply any text already in it and stop the spinner
  filterField.hidden = false;
  applyFilter();
  isLoading.style.display = "none";
});
// No response at all: offline, DNS failure, blocked by CORS and the like
exchangeRatesAjax.addEventListener("error", () => {
  showError(
    "Could not reach the rate service. Check your connection and try again.",
  );
});
// No response within the time limit set at submit
exchangeRatesAjax.addEventListener("timeout", () => {
  showError("The rate service took too long to respond. Try again.");
});

// --- Submit ------------------------------------------------------------------
// The browser checks the sum field's required/min/max first; this handler only
// runs for a valid sum, whether sent with the button or the Enter key.
/** The sum field; the browser validates it before the form submits. */
const sumInput = getElement("sum", HTMLInputElement);

getElement("currency-converter-form", HTMLFormElement).onsubmit = (e) => {
  // Stay on the page instead of the default form navigation
  e.preventDefault();

  // Remember the input, retry the names if needed and reset the status area
  submittedSum = Number(sumInput.value);
  loadCurrencyNames();
  errorMessage.hidden = true;
  isLoading.style.display = "flex";

  // The response is handled by the listeners above
  exchangeRatesAjax.open(
    "GET",
    "https://api.frankfurter.dev/v2/rates?base=" + baseSelect.value,
  );
  exchangeRatesAjax.timeout = 10000;
  exchangeRatesAjax.send();
};
