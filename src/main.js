/**
 * @file Entry point of the currency converter: DOM handling and requests.
 * Pure logic lives in api.js, filter.js and format.js.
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
 * The element IDs used here are defined in index.html.
 */

import { parseCurrencies, parseRatesResponse } from "./api";
import { matchesQuery } from "./filter";
import { formatAmount, formatFullAmount, isCompact } from "./format";

// --- Loading indicator -------------------------------------------------------
// Hidden here and then toggled through style.display by the code below
const isLoading = document.getElementById("isLoading");
isLoading.style.display = "none";

// --- Base currency -----------------------------------------------------------
/** The base currency dropdown. Its value is read directly when submitting. */
const baseSelect = document.getElementById("base");

/**
 * Shows the symbol of the selected base currency next to the sum field.
 * Only EUR and USD are offered, so anything but USD is shown as euro.
 *
 * @returns {void}
 */
const syncCurrencyIndicator = () => {
  document.getElementById("currency-indicator").textContent =
    baseSelect.value === "USD" ? "$" : "€";
};
baseSelect.onchange = syncCurrencyIndicator;
// Browsers may restore the selection on reload without firing "change"
syncCurrencyIndicator();
window.addEventListener("pageshow", syncCurrencyIndicator);

// --- Filter ------------------------------------------------------------------
const filterField = document.getElementById("filter-field");
const currencyFilter = document.getElementById("currency-filter");
const noMatches = document.getElementById("no-matches");

/**
 * Currency code to full name, e.g. "SEK" -> "Swedish Krona". Empty until the
 * names request succeeds. Used by the cards and by the filter.
 *
 * @type {Map<string, string>}
 */
const currencyNames = new Map();

/**
 * Shows only the cards whose code or name contains the typed text, and the
 * "no matching currencies" note when that leaves none.
 * Runs on every keystroke, after a conversion and when names arrive.
 *
 * @returns {void}
 */
const applyFilter = () => {
  let matches = 0;
  document.querySelectorAll("#currency-list > li").forEach((card) => {
    // The code is stored on the card; the name may not be known yet
    const { code } = card.dataset;
    const name = currencyNames.get(code) || "";
    card.hidden = !matchesQuery(code, name, currencyFilter.value);
    if (!card.hidden) matches++;
  });
  noMatches.hidden = matches > 0;
};
currencyFilter.addEventListener("input", applyFilter);

// --- Results and errors ------------------------------------------------------
const currencyList = document.getElementById("currency-list");
const errorMessage = document.getElementById("error-message");

/**
 * The single exit for every failed rates request. Stops the spinner, removes
 * old results (they may belong to another base or sum) and shows the message.
 *
 * @param {string} message Text for the user; inserted as text, not HTML.
 * @returns {void}
 */
const showError = (message) => {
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
 * @param {HTMLLIElement} card A result card with `data-code` and `.card-name`.
 * @returns {void}
 */
const setCardName = (card) => {
  const nameElement = card.querySelector(".card-name");
  const name = currencyNames.get(card.dataset.code) || "";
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
 *
 * @returns {void}
 */
const loadCurrencyNames = () => {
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
 * does not change the result. A string, as read from the input.
 *
 * @type {string}
 */
let submittedSum;

/** Request object for /v2/rates. Calling open() again drops a pending one. */
const exchangeRatesAjax = new XMLHttpRequest();
exchangeRatesAjax.addEventListener("load", () => {
  // 1. Validate: gives either a list of rates or a message for the user
  const { status, responseText } = exchangeRatesAjax;
  const { body, rates, error } = parseRatesResponse(status, responseText);

  console.log("Frankfurter response", status, body);

  if (error) {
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
    listItemElement.style.setProperty("--chars", value.length);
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
document.getElementById("currency-converter-form").onsubmit = (e) => {
  // Stay on the page instead of the default form navigation
  e.preventDefault();

  // Remember the input, retry the names if needed and reset the status area
  submittedSum = document.getElementById("sum").value;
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
