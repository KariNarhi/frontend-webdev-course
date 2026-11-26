/**
 * @file Parsing and validation of Frankfurter API responses.
 * Everything from the network starts as `unknown` and is checked here before
 * the rest of the app sees a typed value.
 * No DOM or network access; main.ts does the requests.
 */

/**
 * One exchange rate as sent by /v2/rates. Only `quote` and `rate` are checked
 * (and needed), so the other fields are optional.
 */
export interface Rate {
  /** Day of the rate, YYYY-MM-DD. */
  date?: string;
  /** Currency converted from. */
  base?: string;
  /** Currency converted to. */
  quote: string;
  /** Units of `quote` per one `base`; always a finite number. */
  rate: number;
}

/**
 * Outcome of a rates request: either `rates` or `error`, never both.
 * Testing `error !== undefined` tells the compiler which one it is.
 */
export type RatesResult =
  | {
      /** Parsed response, kept for logging. */
      body: unknown;
      rates: Rate[];
      error?: undefined;
    }
  | {
      /** Parsed response, or null if it was not JSON. */
      body: unknown;
      rates?: undefined;
      /** Message for the user. */
      error: string;
    };

/** A currency's code and full name, e.g. ["SEK", "Swedish Krona"]. */
export type CurrencyName = [code: string, name: string];

/**
 * JSON.parse that returns null instead of throwing.
 *
 * @param text Response body.
 * @returns The parsed value, still unchecked.
 */
const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** Narrows a value to something whose properties can be read. */
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * Type guard: checks that a list item has what a card needs.
 *
 * @param item One element of the rates response.
 * @returns True for an object with a text quote and a finite rate.
 */
const isRate = (item: unknown): item is Rate =>
  isObject(item) &&
  typeof item.quote === "string" &&
  Number.isFinite(item.rate);

/**
 * Validates the response of /v2/rates.
 *
 * @param status HTTP status code.
 * @param text   Response body.
 */
export const parseRatesResponse = (
  status: number,
  text: string,
): RatesResult => {
  const body = parseJson(text);

  if (status < 200 || status >= 300) {
    // Frankfurter describes errors as {"status": 422, "message": "..."}
    const detail = isObject(body) && body.message ? `: ${body.message}` : "";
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
 * Reads the response of /v2/currencies. Items without a non-empty text code
 * and name are skipped.
 *
 * @param text Response body.
 * @returns The names, or null if the text is not a list.
 */
export const parseCurrencies = (text: string): CurrencyName[] | null => {
  const body = parseJson(text);
  if (!Array.isArray(body)) return null;
  const items: unknown[] = body;
  // flatMap keeps (one pair) or drops (empty list) each item
  return items.flatMap((item): CurrencyName[] =>
    isObject(item) &&
    typeof item.iso_code === "string" &&
    item.iso_code &&
    typeof item.name === "string" &&
    item.name
      ? [[item.iso_code, item.name]]
      : [],
  );
};
