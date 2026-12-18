import assert from "node:assert/strict";
import { insights } from "../src/insights";
const issue = { code: "price_mismatch" };
const m = {
  pid: "1",
  row: {
    source: "merchant",
    report: "products",
    day: "",
    payload: { offer: "A", issues: [issue, issue] },
  },
};
const p = {
  pid: "1",
  row: {
    source: "search",
    report: "page",
    day: "",
    payload: { impressions: 120, clicks: 0 },
  },
};
const [x] = insights([m, m, p, { ...p, row: { ...p.row, report: "daily" } }]);
assert.equal(x.offers, 1);
assert.equal(x.advice.length, 2);
assert.equal(x.impressions, 120);
assert.equal(x.ctr, "0.00%");
assert.equal(x.views, null);
assert.equal(x.urgent, true);
assert.deepEqual(insights([{ row: p.row }]), []);
const record = (
  source: string,
  report: string,
  payload: Record<string, unknown>,
) => ({
  pid: "1",
  row: { source, report, day: "", payload },
});
const [combined] = insights([
  record("merchant", "free", { impressions: "0", clicks: 1 }),
  record("analytics", "pagePath", { screenPageViews: "12" }),
  record("analytics", "landingPage", { screenPageViews: "12" }),
  record("analytics", "itemId", { itemsAddedToCart: 0 }),
  record("analytics", "itemId", { itemsAddedToCart: 19, thresholded: true }),
  record("pinterest", "daily", { IMPRESSION: 4, OUTBOUND_CLICK: 0 }),
  record("pinterest", "daily", { IMPRESSION: 6, OUTBOUND_CLICK: 0, SAVE: 3 }),
]);
assert.equal(combined.freeImpressions, 0);
assert.equal(combined.freeClicks, 1);
assert.equal(combined.advice.length, 1);
assert.equal(combined.pageViews, 12);
assert.equal(combined.added, 0);
assert.equal(combined.pinImpressions, 10);
assert.equal(combined.outbound, 0);
assert.equal(combined.saves, null);
assert.equal(combined.impressions, null);
const [ranked] = insights([
  record("search", "page", { impressions: 100, clicks: 5, position: 9 }),
  record("search", "page", { impressions: 300, clicks: 8, position: 13 }),
  record("merchant", "products", {
    offer: "1",
    issues: [
      { code: "a", severity: "DISAPPROVED" },
      { code: "a", severity: "DISAPPROVED" },
    ],
  }),
  record("merchant", "products", {
    offer: "2",
    issues: [{ code: "b", severity: "NOT_IMPACTED" }],
  }),
]);
assert.equal(ranked.position, "12.0");
assert.equal(ranked.urgent, true);
assert.equal(ranked.rejected, 1);
assert.equal(ranked.unaffected, 1);

import { test } from "node:test";
import {
  imageGroups,
  searchGroups,
  recommend,
  impact,
  type Entry,
} from "../src/decision";
import { snapshot } from "../src/effects";
const sample = (pid: string): Entry => ({
  pid,
  key: pid,
  state: "已关联",
  row: {
    source: "merchant",
    day: "2026-01-01",
    report: "products",
    payload: {
      imageLink: "https://cdn.shopify.com/a.jpg",
      offer: "shopify_US_" + pid + "_" + pid,
      issues: [
        {
          code: "low_image_quality",
          severity: "NOT_IMPACTED",
          applicableCountries: ["US"],
        },
      ],
    },
  },
});
const products = ["1", "2"].map((id) => ({
  id,
  status: "ACTIVE",
  published_at: "2025-01-01",
  title: id,
  url: null,
}));
test("Shared images and completed work do not create duplicate recommendations", () => {
  const entries = [sample("1"), sample("2"), sample("2")];
  const [g] = imageGroups(entries);
  assert.deepEqual(
    [g.offers.size, g.products.size, g.variants.size, g.countries.size],
    [2, 2, 2, 1],
  );
  assert.equal(recommend(products, entries, [], 10, 0).length, 1);
  assert.equal(
    recommend(
      products,
      entries,
      [
        {
          id: "1",
          product_id: "1",
          state: "done",
          note: null,
          week_start: "2025-12-29",
        },
      ],
      10,
      0,
    ).length,
    0,
  );
});
test("Price rejection bypasses age but not publication", () => {
  const e = sample("1");
  e.row.payload.issues = [{ code: "price_mismatch", severity: "DISAPPROVED" }];
  assert.equal(recommend(products, [e], [], 10, 10000)[0].priority, "高");
  assert.equal(
    recommend([{ ...products[0], published_at: null }], [e], [], 10, 0).length,
    0,
  );
});
const hits = Array.from({ length: 14 }, (_, i) => ({
  source: "search",
  day: "2025-01-" + String(i + 1).padStart(2, "0"),
  report: "page",
  payload: {
    url: "/products/sample",
    impressions: i < 7 ? 50 : 20,
    clicks: 0,
    position: i < 7 ? 8 : 12,
  },
}));
test("GSC declines require comparable windows and a sufficient sample", () => {
  const evaluate = (n: number) =>
    searchGroups(hits.slice(n), "page", "2025-01-08", "2025-01-01")[0];
  assert.match(evaluate(0).reason, /曝光下降.*排名下降/);
  assert.doesNotMatch(evaluate(1).reason, /下降/);
  assert.equal(evaluate(13).reason, "初步观察");
  assert.equal(evaluate(13).tip, "—");
});
test("Effect windows exclude change date, sparse windows stay null", () => {
  const rows = hits.map((row) => ({ ...sample("1"), row }));
  assert.equal(snapshot(rows, "2025-01-08")["7天 · 自然曝光"], 350);
  assert.equal(snapshot(rows, "2025-01-08", true)["7天 · 自然点击"], null);
  assert.equal(snapshot(rows, "2025-01-08")["7天 · 自然点击"], 0);
  assert.deepEqual(
    [impact(null, 0), impact(0, 1), impact(100, 95), impact(100, 85)],
    ["数据不足", "有效改善", "暂无明显变化", "表现下降"],
  );
});

test("Closed tasks suppress same fingerprint, allow changed health findings", () => {
  const item = {
    ...products[0],
    fingerprint: "old",
    issues: [{ code: "title", reason: "title", fix: "edit" }],
  };
  const closed = {
    product_id: item.id,
    state: "done",
    id: "one",
    week_start: "2025-12-29",
    note: null,
    fingerprint: "old",
  };
  assert.equal(recommend([item], [], [closed], 10, 0).length, 0);
  assert.equal(
    recommend([{ ...item, fingerprint: "new" }], [], [closed], 10, 0).length,
    1,
  );
});
test("Query pairs retain product and sample thresholds", () => {
  const pair = (n: number) => ({
    ...sample("1"),
    row: {
      ...hits[0],
      report: "queryPage",
      payload: { ...hits[0].payload, query: "test phrase", impressions: n },
    },
  });
  assert.equal(recommend(products, [pair(5)], [], 10, 0).length, 0);
  const [result] = recommend(products, [pair(105)], [], 10, 0);
  assert.equal(result.p.id, "1");
  assert.match(result.tips.join(" "), /test phrase/);
  assert.equal(
    searchGroups(
      [{ ...hits[0], payload: { clicks: "", impressions: 150 } }],
      "page",
      "2025-01-01",
      "2024-12-25",
    )[0].now,
    null,
  );
});
test("Effect comparison treats lower rank numbers as improvement", async () => {
  const { changes } = await import("../src/effects");
  const rows = hits.map((row) => ({ ...sample("1"), row }));
  const baseline = snapshot(rows, "2025-01-08");
  assert.equal(baseline["7天 · 搜索 CTR (%)"], 0);
  const event = {
    id: "a",
    product_id: "1",
    field_name: "title",
    reason: "test",
    old_content: "a",
    new_content: "b",
    changed_on: "2025-01-07",
    baseline: { "7天 · 平均排名": 15 },
  };
  const results = changes(event, rows);
  assert.equal(
    results.find((x) => x.窗口 === "7天 · 平均排名")?.表现,
    "有效改善",
  );
  assert.equal(
    results.find((x) => x.窗口 === "14天 · 平均排名")?.表现,
    "数据不足",
  );
});

test("Do not treat an unrelated main image as a confirmed issue", () => {
  const row = sample("1");
  const issue = (attribute: string) => {
    row.row.payload.issues = [{ code: "low_image_quality", attribute }];
    return imageGroups([row])[0];
  };
  assert.equal(issue("additional_image_link").url, "");
  assert.equal(issue("").confirmed, false);
  assert.equal(issue("image_link").confirmed, true);
  assert.equal(issue("image link").confirmed, true);
});

import {
  bands,
  defaults,
  stage,
  plan,
  drafts,
  opportunity,
} from "../src/opportunity";
test("observation bands are configurable, volume and position influence score", () => {
  assert.deepEqual(
    [19, 20, 49, 50, 99, 100].map((n) => stage(n, defaults)),
    [0, 1, 1, 2, 2, 3],
  );
  assert.deepEqual(bands("10,30,60"), [10, 30, 60]);
  assert.deepEqual(bands("30,20,0"), defaults);
  assert.ok(
    opportunity(50, 0, 10, defaults).points >
      opportunity(20, 0, 40, defaults).points,
  );
  assert.equal(opportunity(50, 4, 3, defaults).points, 0);
});
test("later disapproval can reopen work but stale snapshot cannot", () => {
  const e = sample("1");
  e.row.payload.issues = [{ code: "price_mismatch", severity: "DISAPPROVED" }];
  const done = {
    id: "1",
    product_id: "1",
    state: "done",
    week_start: "2025-12-29",
    completed_at: "2026-01-01",
    note: null,
  };
  assert.equal(recommend(products, [e], [done], 10, 0).length, 0);
  e.row.day = "2026-01-02";
  assert.equal(recommend(products, [e], [done], 10, 10000)[0].priority, "高");
});
test("Pinterest ranks by observed engagement and de-duplicates daily records", () => {
  const row = (report: string, payload: Record<string, unknown>): Entry => ({
    ...sample("1"),
    row: { report, source: "pinterest", payload, day: "2026-12-17" },
  });
  const d = row("daily", {
    pin: "9",
    IMPRESSION: 70,
    SAVE: 3,
    OUTBOUND_CLICK: 0,
  });
  const entries = [
    row("boards", { id: "a", name: "Ideas" }),
    row("pins", { board: "a", pin: "9" }),
    d,
    d,
  ];
  const s = plan(products, entries, defaults);
  assert.equal(s.best[0].n, 70);
  assert.equal(s.weak.length, 1);
  assert.equal(s.missing.length, 1);
  assert.equal(insights(entries)[0].saves, 3);
  assert.equal(recommend(products, entries, [], 10, 0)[0].p.id, "1");
  assert.equal(plan(products, [d], defaults).missing.length, 0);
});
test("drafts preserve measurements and supplied descriptions", () => {
  const r = drafts({
    title: "Letter Sticker – 1.6–2cm",
    description: "First. Second. Third.",
    seo_description: null,
    seo_title: null,
    alt: null,
  });
  assert.equal(r.length, 5);
  assert.ok(r[0].after.includes("1.6–2 cm"));
  assert.equal(r[3].after.replace(/\s+/g, " "), "First. Second. Third.");
  assert.ok(!r.some((x) => x.after.includes("Iron-On")));
});
