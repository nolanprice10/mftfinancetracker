import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTicker, isAllowedRange } from "../supabase/functions/fetch-stock-price/validate.ts";

test("accepts ordinary stock and crypto symbols", () => {
  assert.equal(normalizeTicker("aapl", "stock"), "AAPL");
  assert.equal(normalizeTicker("BRK.B", "stock"), "BRK.B");
  assert.equal(normalizeTicker("^GSPC", "stock"), "^GSPC");
  assert.equal(normalizeTicker("bitcoin", "crypto"), "BTC-USD");
  assert.equal(normalizeTicker("sol", "crypto"), "SOL-USD");
});

test("rejects anything that could change the upstream path or query", () => {
  for (const bad of ["AAPL/../../v7/finance/quote", "AAPL?x=1", "AAPL#frag", "a b", "%2F", "", "A".repeat(20)]) {
    assert.equal(normalizeTicker(bad, "stock"), null, bad);
  }
  assert.equal(normalizeTicker(42, "stock"), null);
  assert.equal(normalizeTicker(undefined, "stock"), null);
});

test("only allows known range/interval pairs", () => {
  assert.equal(isAllowedRange("1mo", "1d"), true);
  assert.equal(isAllowedRange("1d", "5m"), true);
  assert.equal(isAllowedRange("max", "1d"), false);
  assert.equal(isAllowedRange("1mo", "1m"), false);
  assert.equal(isAllowedRange("__proto__", "1d"), false);
});
