/** @file Unit tests of the number formatting in src/format.ts. */

import { describe, expect, it } from "vitest";
import { formatAmount, formatFullAmount, isCompact } from "../src/format";

// Each row is [input amount, expected card text]
describe("formatAmount", () => {
  // One row per size range, including both sides of the limits
  it.each([
    [0, "0.00"],
    [0.5, "0.5"],
    [0.000018534, "0.00001853"],
    [0.0000001, "0.0000001"],
    [0.123456, "0.1235"],
    [1, "1.00"],
    [1.005001, "1.01"],
    [1754.8, "1,754.80"],
    [11227600, "11,227,600.00"],
    [999999999, "999,999,999.00"],
    [1e9, "1B"],
    [1006620000, "1.01B"],
    [3.29894e12, "3.3T"],
    [1e12, "1T"],
  ])("formats %s as %s", (amount, expected) => {
    expect(formatAmount(amount)).toBe(expected);
  });

  // Amounts that round up across a format boundary must use the form of the
  // number they round to
  it.each([
    [0.99999, "1.00"],
    [0.99995, "1.00"],
    [0.99994, "0.9999"],
    [999999999.999, "1B"],
    [999999999.99, "999,999,999.99"],
  ])("rounds %s to %s", (amount, expected) => {
    expect(formatAmount(amount)).toBe(expected);
  });
});

// isCompact decides both the short form and the card tooltip
describe("compact amounts", () => {
  it("starts at one billion", () => {
    expect(isCompact(999999999)).toBe(false);
    expect(isCompact(1e9)).toBe(true);
  });

  it("includes amounts that round up to one billion", () => {
    expect(isCompact(999999999.999)).toBe(true);
  });

  it("keeps every digit in the full form", () => {
    expect(formatFullAmount(3298940000000)).toBe("3,298,940,000,000.00");
  });
});
