import type { SourceRow } from "./association";
export const day = (ago: number) =>
  new Date(Date.now() + 8 * 3600000 - ago * 86400000)
    .toISOString()
    .slice(0, 10);
export function metric(rows: SourceRow[], k: string, days: number) {
  if (rows.some((r) => r.payload.thresholded === true)) return "受隐私阈值限制";
  const values = rows.map((r) => r.payload[k]);
  if (
    !rows.length ||
    values.some(
      (x) =>
        !(typeof x === "number" || (typeof x === "string" && x.trim())) ||
        !Number.isFinite(Number(x)),
    )
  )
    return "暂无完整数据";
  const n = new Set(rows.map((r) => r.day)).size;
  return (
    values
      .map(Number)
      .reduce((a, b) => a + b, 0)
      .toLocaleString("zh-CN") + (n === days ? "" : "（仅 " + n + " 天）")
  );
}
export function trend(rows: SourceRow[], key: string, dates: string[]) {
  return dates.map((date) => {
    const points = rows.filter((r) => r.day === date);
    const valid =
      points.length > 0 &&
      points.every(({ payload }) => {
        const value = payload[key];
        return (
          !payload.thresholded &&
          (typeof value === "number" ||
            (typeof value === "string" && value.trim() !== "")) &&
          Number.isFinite(Number(value))
        );
      });
    return {
      date,
      value: valid
        ? points.reduce((total, r) => total + Number(r.payload[key]), 0)
        : null,
    };
  });
}
export function hint(r: SourceRow) {
  const v = r.payload;
  if (
    r.source === "merchant" &&
    r.report === "free" &&
    (v.impressions === "0" || v.impressions === 0) &&
    Number(v.clicks) > 0
  )
    return "有点击但曝光为零，CTR 无法计算。请核对 Merchant Center 同期免费展示报告";
  if (r.report === "products" && Array.isArray(v.issues) && v.issues.length)
    return "核对 Merchant 问题及适用地区，修正源商品后复核";
  if (r.report === "inspection" && v.verdict === "FAIL")
    return "抽查未通过，检查规范网址和抓取限制";
  if (
    r.source === "search" &&
    ["query", "page"].includes(r.report) &&
    Number(v.impressions) >= 100 &&
    v.clicks != null &&
    Number(v.clicks) / Number(v.impressions) < 0.02
  )
    return "单日曝光 ≥100、CTR <2%，核对标题与搜索意图";
  if (
    r.report === "itemId" &&
    Number(v.itemsViewed) >= 100 &&
    v.itemsPurchased === "0" &&
    !v.thresholded
  )
    return "核对购买埋点及库存，暂不判定低转化";
  return "";
}
