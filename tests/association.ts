import assert from "node:assert/strict";
import { canonical, matcher } from "../src/association";
const a = "gid://shopify/Product/1",
  b = "gid://shopify/Product/2";
const items = [
  { id: a, url: "https://letletter.com/products/a" },
  { id: b, url: "https://letletter.com/products/b" },
];
const variants = [
  { id: "gid://shopify/ProductVariant/22", product_id: b, sku: "TEST" },
];
const row = {
  source: "merchant",
  day: "",
  report: "",
  payload: {
    offer: "TEST",
    url: "https://letletter.com/products/a?utm_campaign=test",
  },
};
assert.equal(canonical("https://external.invalid/products/a"), "");
assert.equal(canonical("/collections/c/products/a?gclid=123#x"), "a");
assert.equal(matcher(items, variants, [])(row).state, "冲突");
assert.equal(
  matcher(items, variants, [
    { source: "merchant", external_key: "TEST", product_id: b },
  ])(row).pid,
  b,
);
assert.equal(
  matcher(
    items,
    variants,
    [],
  )({ ...row, payload: { offer: "shopify_US_2_22" } }).pid,
  b,
);
assert.equal(
  matcher(items, variants, [])({ ...row, payload: { offer: "UNKNOWN" } }).pid,
  undefined,
);
console.log("Mapping OK");
const pin = {
  source: "pinterest",
  day: "",
  report: "pins",
  payload: { pin: "1" },
};
assert.equal(matcher(items, variants, [])(pin).pid, undefined);
assert.equal(
  matcher(
    items,
    variants,
    [],
  )({ ...pin, payload: { pin: "1", url: "/products/b" } }).pid,
  b,
);
assert.equal(
  matcher(items, variants, [
    { source: "pinterest", external_key: "1", product_id: b },
  ])(pin).pid,
  b,
);
