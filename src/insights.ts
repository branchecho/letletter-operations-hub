import { defaults, opportunity, pinScore, type Bands } from "./opportunity";
import type { SourceRow } from "./association";

function count(value: unknown) {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim()))
    return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

const fixes = new Map([
  ["price_mismatch", "核对变体落地页、结构化数据与 Feed 的币种和价格"],
  ["price_updated", "检查价格自动更新记录与促销时段"],
  ["low_image_quality", "核对 Feed 主图与原图，确认模糊或过度压缩后再替换"],
  [
    "image_too_small_for_high_resolution",
    "核实 Feed 主图像素和缩放参数，必要时换用高清原图",
  ],
]);
export function insights(
  linked: { row: SourceRow; pid?: string }[],
  t: Bands = defaults,
) {
  type Group = {
    offers: Set<string>;
    problems: Map<string, Set<string>>;
    rejected: Set<string>;
    unaffected: Set<string>;
    ranked: number;
    positionSum: number;
    impressions: number;
    clicks: number;
    pages: number;
    views: number;
    purchased: number;
    observed: number;
    totals: Map<string, number | null>;
  };
  const groups = new Map<string, Group>();
  const pinDays = new Set<string>();
  for (const { row, pid } of linked) {
    if (!pid || row.payload.thresholded) continue;
    const g: Group = groups.get(pid) ?? {
      offers: new Set(),
      problems: new Map(),
      rejected: new Set(),
      unaffected: new Set(),
      ranked: 0,
      positionSum: 0,
      impressions: 0,
      clicks: 0,
      pages: 0,
      views: 0,
      purchased: 0,
      observed: 0,
      totals: new Map(),
    };
    groups.set(pid, g);
    const v = row.payload;
    const add = (key: string) => {
      const n = count(v[key]);
      const total = g.totals.get(key);
      g.totals.set(key, n === null || total === null ? null : (total ?? 0) + n);
    };
    if (row.source === "merchant" && row.report === "free") {
      add("impressions");
      add("clicks");
    }
    if (row.source === "pinterest" && row.report === "daily") {
      if (v.pin) {
        const key = String(v.pin) + "|" + row.day;
        if (pinDays.has(key)) continue;
        pinDays.add(key);
      }
      for (const key of ["IMPRESSION", "OUTBOUND_CLICK", "SAVE", "PIN_CLICK"])
        add(key);
    }
    if (row.source === "analytics" && row.report === "itemId" && !v.thresholded)
      add("itemsAddedToCart");
    if (
      row.source === "analytics" &&
      row.report === "pagePath" &&
      !v.thresholded
    )
      add("screenPageViews");
    if (row.source === "merchant" && row.report === "products" && v.offer) {
      const id = String(v.offer);
      g.offers.add(id);
      if (Array.isArray(v.issues))
        for (const issue of v.issues) {
          if (!issue?.code) continue;
          if (issue.severity === "DISAPPROVED") g.rejected.add(id);
          if (issue.severity === "NOT_IMPACTED") g.unaffected.add(id);
          const ids = g.problems.get(issue.code) ?? new Set<string>();
          ids.add(id);
          g.problems.set(issue.code, ids);
        }
    }
    if (
      row.source === "search" &&
      row.report === "page" &&
      count(v.impressions) !== null &&
      count(v.clicks) !== null
    ) {
      g.pages++;
      g.impressions += Number(v.impressions);
      g.clicks += Number(v.clicks);
      if (Number.isFinite(Number(v.position)) && Number(v.position) > 0) {
        g.ranked += Number(v.impressions);
        g.positionSum += Number(v.position) * Number(v.impressions);
      }
    }
    if (
      row.source === "analytics" &&
      row.report === "itemId" &&
      !v.thresholded &&
      count(v.itemsViewed) !== null &&
      count(v.itemsPurchased) !== null
    ) {
      g.observed++;
      g.views += Number(v.itemsViewed);
      g.purchased += Number(v.itemsPurchased);
    }
  }
  return [...groups]
    .map(([id, g]) => {
      const advice = [...g.problems].map(
        ([code, ids]) =>
          (fixes.get(code) ?? code) + "（" + ids.size + " 个 Offer）",
      );
      const position =
        g.ranked && g.ranked === g.impressions
          ? g.positionSum / g.ranked
          : null;
      if (
        position !== null &&
        g.ranked >= t[2] &&
        position >= 8 &&
        position <= 20
      )
        advice.push(
          "曝光加权平均排名 " +
            position.toFixed(1) +
            "，复核页面搜索词和站内链接",
        );
      if (g.impressions >= t[2] && g.clicks / g.impressions < 0.02)
        advice.push("自然曝光 ≥" + t[2] + " 且 CTR <2%，复核搜索意图和标题");
      if (g.observed && g.views >= 100 && !g.purchased)
        advice.push("核对购买事件和库存，暂不判断转化质量");
      const search = opportunity(g.impressions, g.clicks, position, t);
      const n = g.totals.get("IMPRESSION") ?? null,
        out = g.totals.get("OUTBOUND_CLICK") ?? null,
        saves = g.totals.get("SAVE") ?? null;
      const pins = pinScore(n, saves, out, t);
      if (pins && n && n >= t[1] && out !== null && out / n < 0.01)
        advice.push(
          "Pinterest 站外点击率低于 1%，核对 Pin 落地链接，测试展示成品的封面",
        );
      if (pins && saves && saves >= 2)
        advice.push("结合已有收藏制作同款 DIY 步骤图，复核站外点击");
      const freeImpressions = g.totals.get("impressions") ?? null;
      const freeClicks = g.totals.get("clicks") ?? null;
      if (freeImpressions === 0 && freeClicks)
        advice.push(
          "免费展示有点击但曝光为零，请核对 Merchant Center 同期报表",
        );
      return {
        id,
        search,
        pins,
        freeImpressions,
        freeClicks,
        pageViews: g.totals.get("screenPageViews") ?? null,
        added: g.totals.get("itemsAddedToCart") ?? null,
        pinImpressions: g.totals.get("IMPRESSION") ?? null,
        outbound: g.totals.get("OUTBOUND_CLICK") ?? null,
        saves: g.totals.get("SAVE") ?? null,
        pinClicks: g.totals.get("PIN_CLICK") ?? null,
        position: position?.toFixed(1) ?? null,
        rejected: g.offers.size ? g.rejected.size : null,
        unaffected: g.offers.size ? g.unaffected.size : null,
        automaticPrice: g.problems.has("price_updated"),
        urgent: g.rejected.size > 0 || g.problems.has("price_mismatch"),
        offers: g.offers.size || null,
        impressions: g.pages ? g.impressions : null,
        clicks: g.pages ? g.clicks : null,
        ctr:
          g.impressions > 0
            ? ((100 * g.clicks) / g.impressions).toFixed(2) + "%"
            : null,
        views: g.observed ? g.views : null,
        purchased: g.observed ? g.purchased : null,
        advice,
      };
    })
    .sort(
      (a, b) =>
        Number(b.urgent) - Number(a.urgent) ||
        b.advice.length - a.advice.length ||
        (b.impressions ?? -1) - (a.impressions ?? -1),
    );
}
