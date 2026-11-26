/** @file Matching logic of the filter box, used by main.js. */

/**
 * Whether a currency's code or name contains the typed text, ignoring case.
 *
 * @param {string} code  Currency code, expected in upper case.
 * @param {string} name  Full name; "" if not known.
 * @param {string} query Raw text from the filter box. Empty matches everything.
 * @returns {boolean}
 */
export const matchesQuery = (code, name, query) => {
  // Surrounding spaces are ignored; spaces inside the text still count
  const wanted = query.trim().toUpperCase();
  return code.includes(wanted) || name.toUpperCase().includes(wanted);
};
