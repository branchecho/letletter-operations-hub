import test from "node:test";
import assert from "node:assert/strict";
import { products, score, defaults } from "../src/model";
import {
  detect,
  links,
  daily,
  sources,
  delta,
  safeCell,
  windows,
} from "../src/operations";
const list = products.map((p) => ({ ...p, value: score(p, defaults) }));
test("scores", () => {
  assert.equal(
    defaults.reduce((a, b) => a + b),
    100,
  );
  assert.ok(list.every((x) => x.value >= 0 && x.value <= 100));
});
test("relations", () =>
  assert.equal(new Set(list.map((p) => links(p).GMC)).size, list.length));
test("failure detection", () =>
  assert.ok(
    detect(list, { Pinterest: "模拟异常" }, {}).some(
      (x) => x.来源 === "Pinterest",
    ),
  ));
test("issue state", () => {
  const id = detect(list, {}, {})[0].ID;
  assert.equal(
    detect(list, {}, { [id]: { state: "已完成", time: "today" } })[0].完成时间,
    "today",
  );
});
test("zero and gaps", () => {
  assert.equal(delta(0, 10), "-100.0%");
  assert.equal(delta(2, 0), "无可比基期");
  assert.equal(windows.length, 6);
  assert.equal(windows[0].订单, "暂无数据");
  assert.equal(sources({ Shopify: "暂无数据" })[0].同步结果, "暂无数据");
});
test("export safety", () => {
  assert.equal(safeCell(" =42"), "' =42");
  assert.equal(safeCell(0), 0);
});
test("daily periods", () => assert.deepEqual(daily(60).slice(30), daily(30)));
