/** @file Matching logic of the filter box, used by main.ts. */

/**
 * Whether a currency's code or name contains the typed text, ignoring case.
 *
 * @param code  Currency code, expected in upper case.
 * @param name  Full name; "" if not known.
 * @param query Raw text from the filter box. Empty matches everything.
 */
export const matchesQuery = (
  code: string,
  name: string,
  query: string,
): boolean => {
  // Surrounding spaces are ignored; spaces inside the text still count
  const wanted = query.trim().toUpperCase();
  return code.includes(wanted) || name.toUpperCase().includes(wanted);
};
