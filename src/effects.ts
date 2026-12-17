import { trend, day } from "./period";
import { impact, type Entry } from "./decision";
const dimensions = [
  ["search", "page", "clicks", "自然点击"],
  ["search", "page", "impressions", "自然曝光"],
  ["analytics", "itemId", "itemsViewed", "商品浏览"],
  ["analytics", "itemId", "itemsAddedToCart", "加购件数"],
  ["merchant", "free", "clicks", "免费点击"],
];
export function snapshot(entries: Entry[], date: string, after = false) {
  const t = Date.parse(date);
  const values: Record<string, number | null> = {};
  for (const size of [7, 14, 28]) {
    const dates = Array.from({ length: size }, (_, i) =>
      new Date(t + 86400000 * (after ? i + 1 : i - size))
        .toISOString()
        .slice(0, 10),
    );
    for (const [source, report, key, label] of dimensions) {
      const rows = entries
        .filter((e) => e.row.source === source && e.row.report === report)
        .map((e) => e.row);
      const points = trend(rows, key, dates);
      values[size + "天 · " + label] =
        dates[size - 1] < day(0) && points.every((p) => p.value != null)
          ? points.reduce((s, p) => s + (p.value ?? 0), 0)
          : null;
    }
    const clicks = values[size + "天 · 自然点击"];
    const impressions = values[size + "天 · 自然曝光"];
    values[size + "天 · 搜索 CTR (%)"] =
      clicks != null && impressions != null && impressions > 0
        ? +((100 * clicks) / impressions).toFixed(3)
        : null;
    const pages = entries.filter(
      (e) =>
        e.row.source === "search" &&
        e.row.report === "page" &&
        dates.includes(e.row.day),
    );
    values[size + "天 · 平均排名"] =
      impressions != null &&
      impressions > 0 &&
      pages.every(
        (e) =>
          Number(e.row.payload.position) > 0 &&
          Number.isFinite(Number(e.row.payload.position)),
      )
        ? +(
            pages.reduce(
              (n, e) =>
                n +
                Number(e.row.payload.position) *
                  Number(e.row.payload.impressions),
              0,
            ) / impressions
          ).toFixed(2)
        : null;
  }
  return values;
}
export type Change = {
  id: string;
  product_id: string;
  changed_on: string;
  field_name: string;
  reason: string;
  old_content: string;
  new_content: string;
  baseline: Record<string, number | null>;
};
export function changes(event: Change, entries: Entry[]) {
  const after = snapshot(
    entries.filter((e) => e.pid === event.product_id),
    event.changed_on,
    true,
  );
  return Object.keys(after).map((k) => ({
    窗口: k,
    修改前: event.baseline[k] ?? "—",
    修改后: after[k] ?? "—",
    表现:
      k.endsWith("平均排名") && event.baseline[k] != null && after[k] != null
        ? impact(-event.baseline[k], -Number(after[k]))
        : impact(event.baseline[k] ?? null, after[k]),
  }));
}
