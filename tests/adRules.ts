import { strict as assert } from "node:assert";
import { test } from "node:test";
import { classify, feed, pilot, status } from "../src/adRules";
const sample = { offer: "shopify_ZZ_1_2", title: "Old English Chenille" };
test("classification and three exact pilot variants", () => {
  assert.equal(classify(sample), "Old English");
  for (const [offer, expected] of pilot)
    assert.equal(classify({ ...sample, offer }), expected);
  assert.equal(classify({ ...sample, title: "Chenille Patch" }), "Chenille");
  assert.equal(classify({ ...sample, title: "Vinyl Stickers" }), "Stickers");
  assert.equal(classify({ ...sample, title: null }), "Others");
});
test("distinguish missing snapshot from matching or conflicting labels", () => {
  assert.equal(status(sample, "Old English"), "未采集");
  const p = { ...sample, customLabels: ["Priority", null, null, null, null] };
  assert.equal(status(p, "Priority"), "已匹配");
  assert.throws(() => feed([p], classify));
  assert.throws(() => feed([sample, sample], classify));
  assert.throws(() => feed([{ ...sample, offer: "=1" }], classify));
  assert.equal(
    feed([sample], classify),
    "id\tcustom_label_0\r\nshopify_ZZ_1_2\tOld English\r\n",
  );
});
