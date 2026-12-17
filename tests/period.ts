import assert from "node:assert/strict";
const sparse = {
  source: "merchant",
  report: "free",
  day: "2026-01-03",
  payload: { impressions: "0", clicks: "2" },
};
assert.match(hint(sparse), /CTR 无法计算/);
assert.match(metric([sparse], "impressions", 7), /^0（仅 1 天）$/);
assert.equal(
  hint({ ...sparse, payload: { clicks: "2", impressions: null } }),
  "",
);
import { metric, hint, trend } from "../src/period";
const r = {
  source: "search",
  report: "page",
  day: "2026-01-01",
  payload: { clicks: 0, impressions: 100 },
};
assert.equal(metric([r], "clicks", 1), "0");
const hidden = {
  ...r,
  day: "2026-01-02",
  payload: { clicks: 10, thresholded: true },
};
assert.match(metric([hidden], "clicks", 1), /隐私/);
assert.deepEqual(
  trend([r, hidden], "clicks", [r.day, hidden.day, "2026-01-03"]).map(
    (p) => p.value,
  ),
  [0, null, null],
);
assert.match(metric([r], "clicks", 7), /仅 1 天/);
assert.match(metric([r], "views", 1), /暂无/);
assert.ok(hint(r));
assert.equal(hint({ ...r, payload: { impressions: 200 } }), "");
assert.equal(hint({ ...r, payload: { impressions: 8, clicks: 0 } }), "");
