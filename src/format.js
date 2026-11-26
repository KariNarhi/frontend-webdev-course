/** @file Number formatting for converted amounts, used by main.js. */


/** Up to 4 significant digits, for amounts below 1. */
const smallValueFormat = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 4,
});
/** Thousands separators and exactly two decimals. */
const valueFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
/** Short form for huge amounts: 1.01B, 3.3T. */
const largeValueFormat = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});

/**
 * Whether formatAmount() shortens the amount. Judged after rounding to cents,
 * so 999,999,999.999 counts as one billion.
 *
 * @param {number} amount Converted amount.
 * @returns {boolean}
 */
export const isCompact = (amount) => Math.round(amount * 100) / 100 >= 1e9;

/**
 * Every digit, with thousands separators and two decimals.
 *
 * @param {number} amount Converted amount.
 * @returns {string}
 */
export const formatFullAmount = (amount) => valueFormat.format(amount);

/**
 * The text shown on a card. The form depends on the size of the amount:
 * below 1 up to 4 significant digits, from one billion the short form,
 * otherwise two decimals.
 *
 * @param {number} amount Converted amount (rate x sum).
 * @returns {string}
 */
export const formatAmount = (amount) => {
  // Two decimals would show small amounts (e.g. BTC) as 0.00
  if (amount > 0 && amount < 1) {
    const small = smallValueFormat.format(amount);
    // 0.99999 rounds up to "1", which should read like other amounts from 1
    return small === "1" ? formatFullAmount(1) : small;
  }
  // Every digit of a huge amount would not fit in a card
  if (isCompact(amount)) return largeValueFormat.format(amount);
  return formatFullAmount(amount);
};
