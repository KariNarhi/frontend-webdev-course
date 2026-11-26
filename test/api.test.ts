/** @file Unit tests of the response parsing in src/api.ts. */

import { describe, expect, it } from "vitest";
import { parseCurrencies, parseRatesResponse, type Rate } from "../src/api";

/** Message for any 2xx response that cannot be used. */
const UNEXPECTED =
  "The rate service sent an unexpected response. Try again later.";
/** A valid item as /v2/rates sends it, optional fields included. */
const rate: Rate = { date: "2026-11-26", base: "EUR", quote: "SEK", rate: 11.23 };

// Success gives `rates`; every failure gives a user-facing `error`
describe("parseRatesResponse", () => {
  it("returns the rates of a successful response", () => {
    const { rates, error } = parseRatesResponse(200, JSON.stringify([rate]));
    expect(rates).toEqual([rate]);
    expect(error).toBeUndefined();
  });

  it("includes the service's message in an error", () => {
    const text = '{"status":422,"message":"invalid currency: XXX"}';
    expect(parseRatesResponse(422, text).error).toBe(
      "The rate service returned an error (422): invalid currency: XXX.",
    );
  });

  // Bodies without a usable "message" field: only the status is reported
  it.each([
    [500, "<html>oops</html>"],
    [404, "{}"],
    [0, ""],
    [301, "null"],
  ])("reports status %s without a message", (status, text) => {
    expect(parseRatesResponse(status, text).error).toBe(
      `The rate service returned an error (${status}).`,
    );
  });

  // 2xx answers that are not a non-empty list
  it.each([
    ["invalid JSON", "{nope"],
    ["an object", '{"rates":{}}'],
    ["null", "null"],
    ["an empty list", "[]"],
  ])("rejects %s", (_, text) => {
    expect(parseRatesResponse(200, text).error).toBe(UNEXPECTED);
  });

  // A single unusable item rejects the list, even next to a good one
  it.each([
    ["null", null],
    ["no quote", { rate: 1 }],
    ["no rate", { quote: "SEK" }],
    ["a text rate", { quote: "SEK", rate: "11.23" }],
    ["a numeric quote", { quote: 5, rate: 1 }],
  ])("rejects a list with an item that is %s", (_, item) => {
    const result = parseRatesResponse(200, JSON.stringify([rate, item]));
    expect(result.error).toBe(UNEXPECTED);
    expect(result.rates).toBeUndefined();
  });
});

// Names are optional, so problems give an empty or null result, no message
describe("parseCurrencies", () => {
  it("returns code and name pairs", () => {
    const text = '[{"iso_code":"SEK","name":"Swedish Krona","symbol":"kr"}]';
    expect(parseCurrencies(text)).toEqual([["SEK", "Swedish Krona"]]);
  });

  it("skips incomplete items", () => {
    const text = '[null,{"iso_code":"SEK"},{"name":"x"}]';
    expect(parseCurrencies(text)).toEqual([]);
  });

  it.each(["{nope", "{}", "null"])("returns null for %s", (text) => {
    expect(parseCurrencies(text)).toBeNull();
  });
});
