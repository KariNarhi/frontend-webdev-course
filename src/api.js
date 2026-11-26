/**
 * @file Parsing and validation of Frankfurter API responses.
 * No DOM or network access; main.js does the requests.
 */

/**
 * JSON.parse that returns null instead of throwing.
 *
 * @param {string} text Response body.
 * @returns {*} The parsed value, or null if the text is not valid JSON.
 */
const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/**
 * Checks that a list item has what a card needs.
 *
 * @param {*} item One element of the rates response.
 * @returns {boolean} True for an object with a text quote and a finite rate.
 */
const isRate = (item) =>
  Boolean(item) &&
  typeof item.quote === "string" &&
  Number.isFinite(item.rate);

/**
 * One exchange rate as sent by /v2/rates.
 *
 * @typedef {object} Rate
 * @property {string} date  Day of the rate, YYYY-MM-DD.
 * @property {string} base  Currency converted from.
 * @property {string} quote Currency converted to.
 * @property {number} rate  Units of `quote` per one `base`.
 */

/**
 * Outcome of a rates request: `rates` on success, `error` otherwise.
 *
 * @typedef {object} RatesResult
 * @property {*}       body    Parsed response, or null; kept for logging.
 * @property {Rate[]}  [rates] Present only on success.
 * @property {string}  [error] Message for the user, present only on failure.
 */

/**
 * Validates the response of /v2/rates.
 *
 * @param {number} status       HTTP status code.
 * @param {string} text         Response body.
 * @returns {RatesResult}
 */
export const parseRatesResponse = (status, text) => {
  const body = parseJson(text);

  if (status < 200 || status >= 300) {
    // Frankfurter describes errors as {"status": 422, "message": "..."}
    const detail = body && body.message ? `: ${body.message}` : "";
    return {
      body,
      error: `The rate service returned an error (${status})${detail}.`,
    };
  }
  // A 2xx answer must be a non-empty list in which every item is usable;
  // one bad item rejects the whole response
  if (!Array.isArray(body) || body.length === 0 || !body.every(isRate)) {
    return {
      body,
      error: "The rate service sent an unexpected response. Try again later.",
    };
  }
  return { body, rates: body };
};

/**
 * Reads the response of /v2/currencies. Incomplete items are skipped.
 *
 * @param {string} text Response body.
 * @returns {Array<[string, string]> | null} [code, name] pairs, or null if the
 *     text is not a list.
 */
export const parseCurrencies = (text) => {
  const body = parseJson(text);
  if (!Array.isArray(body)) return null;
  return body
    .filter((currency) => currency && currency.iso_code && currency.name)
    .map((currency) => [currency.iso_code, currency.name]);
};
