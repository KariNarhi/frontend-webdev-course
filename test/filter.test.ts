/** @file Unit tests of the filter matching in src/filter.ts. */

import { describe, expect, it } from "vitest";
import { matchesQuery } from "../src/filter";

// Each row is [code, name, typed text]
describe("matchesQuery", () => {
  // Matches: code or name, partial, any case, padded, empty, non-ASCII
  it.each([
    ["SEK", "Swedish Krona", "SEK"],
    ["SEK", "Swedish Krona", "se"],
    ["SEK", "Swedish Krona", "krona"],
    ["SEK", "Swedish Krona", "  Swedish  "],
    ["SEK", "Swedish Krona", "h kr"],
    ["SEK", "Swedish Krona", ""],
    ["SEK", "", "sek"],
    ["STN", "São Tomé and Príncipe Second Dobra", "SÃO TOMÉ"],
  ])("matches %s (%s) with '%s'", (code, name, query) => {
    expect(matchesQuery(code, name, query)).toBe(true);
  });

  // Non-matches, including a name search before names are loaded
  it.each([
    ["SEK", "Swedish Krona", "dollar"],
    ["SEK", "", "krona"],
  ])("does not match %s (%s) with '%s'", (code, name, query) => {
    expect(matchesQuery(code, name, query)).toBe(false);
  });
});
